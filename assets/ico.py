# Packs icon-1024.png into the files Windows and the tray need. Needs Pillow.
from PIL import Image
import os
d = os.path.dirname(os.path.abspath(__file__)) + '/'; i = Image.open(d + 'icon-1024.png').convert('RGBA')
i.resize((512, 512), Image.LANCZOS).save(d + 'icon.png'); i.resize((36, 36), Image.LANCZOS).save(d + 'tray.png')
i.save(d + 'icon.ico', sizes=[(n, n) for n in (256, 128, 64, 48, 40, 32, 24, 20, 16)])
