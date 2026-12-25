from PIL import Image,ImageDraw,ImageFilter
r=Image.open('tx/10.png').convert('RGB');d=ImageDraw.Draw(r)
print(r.getpixel((330,330)),r.getpixel((495,75)))
d.rectangle((0,0,255,215),fill=(14,14,15));d.rectangle((0,415,140,511),fill=(14,14,15));r.save('m4-rim.webp',quality=86,method=6)
t=Image.open('tx/11.png').convert('RGB');s=t.crop((240,215,785,800)).copy();m=Image.new('L',t.size,0);ImageDraw.Draw(m).ellipse((20,8,1004,1016),fill=255)
b=Image.new('RGB',t.size,(30,30,31));b.paste(s,(240,215));dd=ImageDraw.Draw(b)
for q in(500,470,440): dd.ellipse((512-q,512-q,512+q,512+q),outline=(38,38,39),width=3)
b.paste(s,(240,215));b.resize((512,512),Image.LANCZOS).save('m4-tyre.webp',quality=82,method=6)
c=Image.open('tx/06.png').convert('RGB').resize((512,512),Image.LANCZOS);c.save('m4-carbon.webp',quality=70,method=6)
