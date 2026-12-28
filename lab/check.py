import base64
import json
from pathlib import Path
import sys
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

root = Path(sys.argv[1])
fixtures = json.loads((root / 'tmp/fixtures.json').read_text())
api = 'http://127.0.0.1:8080/ocs/v2.php/apps/mojito_file_filters/api/v1/facets'

def query(user, folder, status=200):
    credentials = base64.b64encode(f'{user}:Mojito-Test-Only-123!'.encode()).decode()
    headers = {
        'OCS-APIRequest': 'true', 'Authorization': 'Basic ' + credentials,
    }
    if folder is None:
        request = Request(api.replace('/facets', '/catalog') + '?format=json', headers=headers)
    elif isinstance(folder, list):
        headers['Content-Type'] = 'application/json'
        request = Request(api.replace('/facets', '/list') + '?format=json',
                          data=json.dumps({'fileIds': folder}).encode(), headers=headers)
    else:
        request = Request(f'{api}?format=json&folderId={folder}', headers=headers)
    try:
        response = urlopen(request, timeout=30)
    except HTTPError as error:
        response = error
    with response:
        payload = json.load(response)['ocs']
        assert response.status == status, (response.status, payload)
        if status != 200:
            assert not payload['data'], payload
            return
        if folder is None or isinstance(folder, list):
            return payload['data']
        return {tag['name']: tag['count'] for tag in payload['data']['tags']}

for _ in range(30):
    try:
        cars = query('alice', fixtures['cars'])
        break
    except URLError:
        time.sleep(0.1)
else:
    raise RuntimeError('Test HTTP server unreachable')
assert cars['BMW'] == cars['Automobil'] == 3 and cars['Sport und Fitness'] == 0, cars
assert not any(query('alice', fixtures['archive']).values())
catalog = query('bob', None)
assert set(catalog) == {'tags'}
assert {tag['name'] for tag in catalog['tags']} == set(cars) - {'Intern'}
assert all(tag['count'] == 0 for tag in catalog['tags'])
query('alice', fixtures['file'], 404)
query('bob', fixtures['cars'], 404)
query('bob', fixtures['archive'], 404)
print('PASS: direct scope, zero counts, file rejection and cross-user isolation')
query('bob', fixtures['insurance'], 404)
ids = [fixtures['insuranceFile'], fixtures['file'], fixtures['insuranceFile']]
assert not query('bob', ids)['files']
query('bob', [0], 400)
query('bob', [1] * 251, 400)
subprocess.run(['chroot', root, '/usr/local/bin/php', '/fixture.php', 'share'], check=True)
shared = query('bob', fixtures['insurance'])
assert shared['BMW'] == 1 and shared['Automobil'] == 0 and 'Intern' not in shared, shared
result = query('bob', ids)
assert list(result['files']) == [str(fixtures['insuranceFile'])]
assert {tag['name']: tag['count'] for tag in result['tags']} == shared
query('bob', fixtures['cars'], 404)
subprocess.run(['chroot', root, '/usr/local/bin/php', '/fixture.php', 'revoke'], check=True)
query('bob', fixtures['insurance'], 404)
assert not query('bob', ids)['files']
print('PASS: read-only share, invisible tag and revoked access')
