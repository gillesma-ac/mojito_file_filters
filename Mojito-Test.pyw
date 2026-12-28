"""Windows launcher for the isolated interactive Nextcloud lab."""
from pathlib import Path
import socket
import subprocess
import sys
import tkinter as tk
from tkinter import ttk
from urllib.request import urlopen
import webbrowser
import json
from xml.etree import ElementTree

PROJECT = Path(__file__).resolve().parent
VERSION = ElementTree.parse(PROJECT / 'appinfo' / 'info.xml').findtext('version')
for port in range(18535, 18545):
    with socket.socket() as probe:
        probe.settimeout(0.5)
        if probe.connect_ex(('127.0.0.1', port)) != 0:
            break
else:
    raise RuntimeError('Kein freier Port für die lokale Testumgebung')
URL = f'http://127.0.0.1:{port}'
TARGET = URL + '/index.php/apps/files/files?dir=%2FArchiv%2FFahrzeuge%20und%20Mobilit%C3%A4t'
LOG = PROJECT / '.lab' / f'interactive-{port}.log'

def open_preview():
    webbrowser.open(TARGET, new=2)

def close():
    if lab.poll() is None:
        lab.stdin.close()
        status.set('Testumgebung wird beendet …')
        start.config(state='disabled')
        stop.config(state='disabled')
        window.after(200, check_shutdown)
    else:
        window.destroy()

def check_shutdown():
    if lab.poll() is None:
        window.after(250, check_shutdown)
    else:
        window.destroy()

def check_ready():
    if lab.poll() is not None:
        status.set('Die Testumgebung wurde beendet.')
        start.config(state='disabled')
        stop.config(text='Schließen')
        return
    if not started.get():
        try:
            with urlopen(URL + '/status.php', timeout=0.5) as response:
                if json.load(response).get('versionstring') == '35.0.4':
                    started.set(True)
                    status.set('Bereit. Das Fenster zum Testen geöffnet lassen.')
                    start.config(state='normal')
                    open_preview()
        except OSError:
            pass
    window.after(1000, check_ready)

window = tk.Tk()
window.title(f'Mojito {VERSION} – lokaler Test ({port})')
window.resizable(False, False)
panel = ttk.Frame(window, padding=18)
panel.pack()
status = tk.StringVar(value='Nextcloud wird vorbereitet …')
started = tk.BooleanVar(value=False)
ttk.Label(panel, textvariable=status).pack(anchor='w', pady=(0, 10))
ttk.Label(panel, text='Benutzername   bob\nPasswort           Mojito-Test-2026!').pack(anchor='w', pady=(0, 14))
start = ttk.Button(panel, text='Im Browser öffnen', command=open_preview, state='disabled')
start.pack(side='left', padx=(0, 8))
stop = ttk.Button(panel, text='Test beenden', command=close)
stop.pack(side='left')
LOG.parent.mkdir(exist_ok=True)
with LOG.open('wb') as log:
    args = ['wsl.exe', '--', 'env', f'MOJITO_PREVIEW_PORT={port}', 'python3', 'lab/run.py', '--interactive']
    if '--personal' in sys.argv:
        args.append('--personal')
    lab = subprocess.Popen(args,
                           cwd=PROJECT, creationflags=subprocess.CREATE_NO_WINDOW,
                           stdin=subprocess.PIPE, stdout=log, stderr=subprocess.STDOUT)
window.protocol('WM_DELETE_WINDOW', close)
window.after(1000, check_ready)
window.mainloop()
