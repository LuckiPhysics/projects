# Makes FAKE test zips (invented students only) in tests/out/. Needs: pip install pillow reportlab pillow-heif
import io, os, zipfile
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
import pillow_heif; pillow_heif.register_heif_opener()
out = os.path.join(os.path.dirname(__file__), 'out'); os.makedirs(out, exist_ok=True)
def img(t, fmt):
    im = Image.new('RGB', (850, 1100), 'white'); ImageDraw.Draw(im).text((50, 50), t, fill='black')
    b = io.BytesIO(); im.save(b, fmt); return b.getvalue()
def pdf(t, pages=1):
    b = io.BytesIO(); c = canvas.Canvas(b)
    for p in range(pages): c.drawString(72, 720, f'{t} p{p+1}'); c.showPage()
    c.save(); return b.getvalue()
files = {
  'DoeJane_1234567/IMG_1234.png': img('Jane', 'PNG'),
  'SmithBobby_2345678/scan.pdf': pdf('Bobby', 2),
  'DeLaCruzMaria_3456789/a.jpg': img('Maria', 'JPEG'),
  'DeLaCruzMaria_3456789/b.pdf': pdf('Maria'),
  'GarciaLuis_4567890/IMG_0001.HEIC': img('Luis', 'HEIF'),
  'ZzzUnknown_9999999/x.png': img('who', 'PNG'),
}
def write(name, mapper):
    with zipfile.ZipFile(os.path.join(out, name), 'w') as z:
        for k, v in files.items(): z.writestr(zipfile.ZipInfo(mapper(k)), v)
write('normal.zip', lambda k: k)
write('backslash.zip', lambda k: k.replace('/', '\\'))   # how OnCampus zips actually arrive
write('flat.zip', lambda k: k.replace('/', '_'))
write('anon.zip', lambda k: 'file' + str(abs(hash(k)) % 1000) + '.' + k.split('.')[-1])
print('Wrote fake zips to', out)
