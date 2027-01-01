# Makes the Streamy app icon, splash logo and in-app ST mark from assets/streamy-src.jpg
from PIL import Image, ImageDraw, ImageFilter
src = Image.open('assets/streamy-src.jpg').convert('RGB')
W = src.size[0]
# App icon: full logo on black, square (Android rounds it itself)
src.resize((1024, 1024), Image.LANCZOS).save('assets/icon.png')
# Splash logo (same picture, black background)
sp = Image.new('RGB', (720, 720), (0, 0, 0))
sm = Image.new('L', (720, 720), 0); ImageDraw.Draw(sm).ellipse((-30, -30, 750, 750), fill=255)
sp.paste(src.resize((720, 720), Image.LANCZOS), (0, 0), sm.filter(ImageFilter.GaussianBlur(40)))
sp.save('assets/splash-logo.png')
# Adaptive icon: logo shrunk into Android's safe zone on black
edge = src.getpixel((4, 4))
fg = Image.new('RGB', (1024, 1024), edge)
logo = src.resize((780, 780), Image.LANCZOS)
m = Image.new('L', (780, 780), 0); ImageDraw.Draw(m).rectangle((20, 20, 760, 760), fill=255)
m = m.filter(ImageFilter.GaussianBlur(16))
fg.paste(logo, (122, 122), m)
fg.save('assets/adaptive-icon.png')
# In-app ST mark: the ST letters with the dark background made see-through
big = src.resize((1024, 1024), Image.LANCZOS)
st = big.crop((120, 250, 960, 790)).convert('RGBA')
px = st.load()
for y in range(st.size[1]):
    for x in range(st.size[0]):
        r, g, b, _ = px[x, y]
        v = max(r, g, b)
        a = max(0, min(255, int((v - 38) * 2.2)))
        if a < 255 and a > 0:
            k = 255 / max(a, 1)
            # lift colour so edges keep their glow instead of going grey
            r, g, b = [min(255, int(ch * min(k, 2.5))) for ch in (r, g, b)]
        px[x, y] = (r, g, b, a)
bb = st.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
st = st.crop(bb)
h = 256; st = st.resize((int(st.size[0] * h / st.size[1]), h), Image.LANCZOS)
st.save('assets/brand-mark.png')
print('images ready', st.size)

# Watermark for saved videos: ST mark + "Streamy", soft shadow
from PIL import ImageFont
font = ImageFont.truetype('node_modules/@expo-google-fonts/unbounded/700Bold/Unbounded_700Bold.ttf', 150)
mark = Image.open('assets/brand-mark.png').convert('RGBA'); mark = mark.resize((int(mark.size[0] * 220 / mark.size[1]), 220), Image.LANCZOS)
tb = ImageDraw.Draw(Image.new('L', (1, 1))).textbbox((0, 0), 'Streamy', font=font)
pad = 40; gap = 24
Wm = pad + mark.size[0] + gap + (tb[2] - tb[0]) + pad; Hm = pad * 2 + 220
wm = Image.new('RGBA', (Wm, Hm), (0, 0, 0, 0))
wm.alpha_composite(mark, (pad, pad))
ImageDraw.Draw(wm).text((pad + mark.size[0] + gap - tb[0], pad + (220 - (tb[3] - tb[1])) // 2 - tb[1]), 'Streamy', font=font, fill='white')
sh = Image.new('RGBA', (Wm, Hm), (0, 0, 0, 0)); sh.putalpha(wm.getchannel('A').point(lambda v: int(v * .5)).filter(ImageFilter.GaussianBlur(14)))
out = Image.new('RGBA', (Wm, Hm), (0, 0, 0, 0)); out.alpha_composite(sh, (0, 6)); out = Image.alpha_composite(out, wm)
out.putalpha(out.getchannel('A').point(lambda v: int(v * .92)))
out.resize((Wm // 2, Hm // 2), Image.LANCZOS).save('assets/watermark.png')
print('watermark ready', out.size)
