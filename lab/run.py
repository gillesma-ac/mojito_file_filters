"""Disposable WSL2 lab. Run with python3 lab/run.py from the repository."""
import os
import hashlib
import secrets
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from images import CACHE, IMAGES, fetch
from preview import PORT, serve, wait_for_close

def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)

def prepare():
    for name, digest in IMAGES.items():
        target = CACHE / name
        if not target.is_dir():
            layers = fetch(name, digest)
            temp = Path(tempfile.mkdtemp(dir=CACHE))
            for layer in layers:
                run('tar', '-xf', layer, '-C', temp, '--no-same-owner', '--no-same-permissions', '--exclude=dev/*')
            temp.rename(target)

def sandbox(base):
    if os.geteuid() != 0 or os.getpid() != 1:
        raise RuntimeError('Run lab/run.py without arguments to create the namespaces')
    run('ip', 'link', 'set', 'lo', 'up')
    interactive = '--interactive' in sys.argv
    if not base.is_dir():
        raise RuntimeError('Missing temporary directory')
    for name in IMAGES:
        root = base / name
        upper = base / (name + '-upper')
        work = base / (name + '-work')
        for path in (root, upper, work):
            path.mkdir()
        options = f'lowerdir={CACHE / name},upperdir={upper},workdir={work}'
        run('mount', '-t', 'overlay', 'overlay', '-o', options, root)
        for device in ('null', 'urandom', 'random'):
            dest = root / 'dev' / device
            dest.parent.mkdir(exist_ok=True)
            dest.touch(exist_ok=True)
            run('mount', '--bind', '/dev/' + device, dest)
        (root / 'proc').mkdir(exist_ok=True)
        run('mount', '-t', 'proc', 'proc', root / 'proc')
        (root / 'etc/hosts').write_text('127.0.0.1 localhost\n')
    nc = base / 'nextcloud'
    html = nc / 'var/www/html'
    run('mount', '--bind', nc / 'usr/src/nextcloud', html)
    app = html / 'apps/mojito_file_filters'
    for part in ('lib', 'appinfo'):
        shutil.copytree(part, app / part)
    if Path('build').is_dir():
        shutil.copytree('build', app, dirs_exist_ok=True)
    if '--personal' in sys.argv:
        archive = Path('.lab/personal_tags-0.1.1.tar.gz')
        if hashlib.sha256(archive.read_bytes()).hexdigest() != '3ab261bb11c11fc68f62f23d068d8313c8b1486b9eaab4634979a97a52b743d8':
            raise RuntimeError('Unexpected personal_tags archive')
        run('tar', '-xf', archive, '-C', html / 'apps', '--no-same-owner')
    for file in ('fixture.php', 'router.php'):
        shutil.copy('lab/' + file, nc / file)
    pg = ['unshare', '--map-user=70', '--map-group=70', '--keep-caps', 'chroot', base / 'postgres']
    redis = ['chroot', base / 'redis']
    php = ['chroot', nc, '/usr/local/bin/php']
    occ = php + ['/var/www/html/occ']
    run(*pg, 'initdb', '-D', '/tmp/db', '-U', 'mojito', '-A', 'trust', '--locale=C', '-E', 'UTF8')
    services = [
        subprocess.Popen(pg + ['postgres', '-D', '/tmp/db', '-h', '127.0.0.1']),
        subprocess.Popen(redis + ['redis-server', '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no']),
    ]
    try:
        for _ in range(50):
            if subprocess.run(pg + ['pg_isready', '-h', '127.0.0.1', '-U', 'mojito', '-d', 'postgres']).returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError('PostgreSQL unavailable')
        run(*occ, 'maintenance:install', '--database', 'pgsql', '--database-host', '127.0.0.1',
            '--database-name', 'postgres', '--database-user', 'mojito', '--database-pass', 'lab',
            '--admin-user', 'alice', '--admin-pass', secrets.token_urlsafe(24) if interactive else 'Mojito-Test-Only-123!', '--data-dir', '/data')
        run(*occ, 'status')
        run(*occ, 'config:system:set', 'redis', 'host', '--value=127.0.0.1')
        run(*occ, 'config:system:set', 'memcache.local', '--value=\\OC\\Memcache\\Redis')
        host = f'127.0.0.1:{PORT if interactive else 8080}'
        run(*occ, 'config:system:set', 'trusted_domains', '1', '--value=' + host)
        run(*occ, 'config:system:set', 'overwrite.cli.url', '--value=http://' + host)
        run(*occ, 'app:enable', 'mojito_file_filters')
        if '--personal' in sys.argv:
            run(*occ, 'app:enable', 'personal_tags')
            run(*occ, 'config:app:set', 'systemtags', 'restrict_creation_to_admin', '--type=boolean', '--value=true')
        if '--browser' in sys.argv or '--load' in sys.argv or '--personal' in sys.argv or interactive:
            run(*occ, 'app:disable', 'firstrunwizard')
        password = 'Mojito-Test-2026!' if interactive else 'Mojito-Test-Only-123!'
        run(*occ, 'user:add', '--password-from-env', 'bob', env={**os.environ, 'OC_PASS': password})
        run(*php, '/fixture.php')
        if interactive:
            run(*occ, 'user:setting', 'bob', 'core', 'lang', 'de')
            run(*php, '/fixture.php', 'browser')
            run(*php, '/fixture.php', 'preview')
            if '--personal' in sys.argv:
                run(*php, '/fixture.php', 'personal')
        services.append(subprocess.Popen(php + ['-S', '127.0.0.1:8080', '-t', '/var/www/html', '/router.php']))
        if interactive:
            with serve(base, inside=True) as server:
                print('MOJITO_READY', flush=True)
                wait_for_close()
                server.shutdown()
        else:
            run(sys.executable, 'lab/check.py', nc)
            if '--personal' in sys.argv:
                run(*php, '/fixture.php', 'preview')
                run(*php, '/fixture.php', 'personal')
                run_browser('personal')
            elif '--load' in sys.argv:
                for size in (1000, 10000):
                    run(*php, '/fixture.php', 'load', str(size))
                    run(*occ, 'files:scan', '--path=alice/files/Lasttest')
                    run(*php, '/fixture.php', 'load-tags', str(size))
                    run_browser(str(size), nc / 'tmp/load.json')
            elif '--browser' in sys.argv:
                run(*php, '/fixture.php', 'browser')
                run(*php, '/fixture.php', 'people')
                run_browser('enabled')
                run(*php, '/fixture.php', 'revoke')
                run(*php, '/fixture.php', 'preview')
                run(*php, '/fixture.php', 'bob')
                run_browser('bob')
        run(*occ, 'app:disable', 'mojito_file_filters')
        if '--browser' in sys.argv and not interactive and '--personal' not in sys.argv:
            run_browser('disabled')
    finally:
        for process in reversed(services):
            # The entire database and all writable layers are disposable.
            process.kill()
            process.wait(timeout=10)

def run_browser(mode, ids=None):
    tools = CACHE / 'tools'
    script = tools / ('load.mjs' if '--load' in sys.argv else 'personal.mjs' if mode == 'personal' else 'browser.mjs')
    shutil.copy(Path('lab') / script.name, script)
    env = {**os.environ, 'LD_LIBRARY_PATH': str(tools / 'libs/usr/lib/x86_64-linux-gnu')}
    if ids:
        env['MOJITO_LOAD_IDS'] = str(ids)
    if '--screenshots' in sys.argv:
        preview = Path.cwd() / '.lab' / 'preview'
        preview.mkdir(parents=True, exist_ok=True)
        env['MOJITO_PREVIEW'] = str(preview)
    run(tools / 'bin/node', script, mode, env=env)

if __name__ == '__main__':
    if sys.argv[1:2] == ['--inside']:
        sandbox(Path(sys.argv[2]))
    else:
        prepare()
        if '--browser' in sys.argv or '--load' in sys.argv or ('--personal' in sys.argv and '--interactive' not in sys.argv):
            from browser_setup import prepare_browser
            prepare_browser()
        os.environ.update(PHP_MEMORY_LIMIT='512M', PHP_UPLOAD_LIMIT='16M')
        with tempfile.TemporaryDirectory(dir=CACHE) as temp:
            bridge = None
            try:
                if '--interactive' in sys.argv:
                    bridge = serve(Path(temp), inside=False)
                run('unshare', '-Urnmpf', '--kill-child', sys.executable, __file__, '--inside', temp, *sys.argv[1:])
            finally:
                if bridge:
                    bridge.shutdown()
                    bridge.server_close()
                for work in Path(temp).glob('*-work/work'):
                    work.chmod(0o700)
