"""Download verified Linux amd64 layers into a private WSL cache."""
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request

IMAGES = {
    'nextcloud': '8c1f902eaa3790823facb734357a6697d606ef483a19a9db2b4999635085cfe1',
    'postgres': '84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325',
    'redis': '7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe',
}
CACHE = Path.home() / '.cache/mojito-filters'
CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)

def fetch(name, digest):
    repo = 'library/' + name
    url = 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:' + repo + ':pull'
    token = json.load(urllib.request.urlopen(url))['token']

    def download(kind, digest):
        path = CACHE / digest.split(':')[1]
        if not path.exists():
            url = f'https://registry-1.docker.io/v2/{repo}/{kind}/{digest}'
            headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json'}
            temp = path.with_suffix('.partial')
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90) as response, temp.open('wb') as f:
                checksum = hashlib.sha256()
                while block := response.read(1024 * 1024):
                    checksum.update(block)
                    f.write(block)
            if 'sha256:' + checksum.hexdigest() != digest:
                raise ValueError('Digest mismatch: ' + digest)
            temp.replace(path)
        return path

    index = json.loads(download('manifests', 'sha256:' + digest).read_bytes())
    platform = next(item for item in index['manifests'] if item['platform']['os'] == 'linux' and item['platform']['architecture'] == 'amd64')
    manifest = json.loads(download('manifests', platform['digest']).read_bytes())
    layers = []
    for layer in manifest['layers']:
        print(name, layer['size'], flush=True)
        layers.append(download('blobs', layer['digest']))
    return layers

if __name__ == '__main__':
    for name, digest in IMAGES.items():
        fetch(name, digest)
