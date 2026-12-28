"""Download browser test tools into the WSL lab cache, without installing system packages."""
import hashlib
from pathlib import Path
import subprocess
import urllib.request
from images import CACHE

TOOLS = CACHE / 'tools'
NODE = 'node-v24.14.0-linux-x64.tar.xz'
CHECKSUM = '41cd79bb7877c81605a9e68ec4c91547774f46a40c67a17e34d7179ef11729df'

def prepare_browser():
    if not Path('build/js/mojito_file_filters-init.js').is_file():
        raise RuntimeError('Build the browser bundle first with npm run build')
    TOOLS.mkdir(exist_ok=True)
    node = TOOLS / 'bin/node'
    if not node.exists():
        archive = TOOLS / NODE
        urllib.request.urlretrieve('https://nodejs.org/dist/v24.14.0/' + NODE, archive)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != CHECKSUM:
            raise RuntimeError('Unexpected Node archive checksum')
        subprocess.run(['tar', '-xf', archive, '--strip-components=1'], cwd=TOOLS, check=True)
    if not (TOOLS / 'node_modules/playwright-core').exists():
        subprocess.run([node, 'lib/node_modules/npm/bin/npm-cli.js', 'install', '--no-audit',
                        '--ignore-scripts', '--no-fund', '@sparticuz/chromium@158.0.1',
                        'playwright-core@1.66.1'], cwd=TOOLS, check=True)
    if not (TOOLS / 'libs/usr/lib/x86_64-linux-gnu/libnss3.so').exists():
        subprocess.run(['apt-get', 'download', 'libnss3/jammy', 'libnspr4/jammy'], cwd=TOOLS, check=True)
        for package in TOOLS.glob('*.deb'):
            subprocess.run(['dpkg-deb', '-x', package, 'libs'], cwd=TOOLS, check=True)
