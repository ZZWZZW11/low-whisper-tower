"""Build the clockmaker's engraved digits/keycaps (original 5×7 outlines)."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

patterns = {
    '0': ['01110','10001','10011','10101','11001','10001','01110'],
    '1': ['00100','01100','10100','00100','00100','00100','11111'],
    '2': ['01110','10001','00001','00010','00100','01000','11111'],
    '3': ['11110','00001','00001','01110','00001','00001','11110'],
    '4': ['00010','00110','01010','10010','11111','00010','00010'],
    '5': ['11111','10000','10000','11110','00001','10001','01110'],
    '6': ['00110','01000','10000','11110','10001','10001','01110'],
    '7': ['11111','00001','00010','00100','00100','01000','01000'],
    '8': ['01110','10001','10001','01110','10001','10001','01110'],
    '9': ['01110','10001','10001','01111','00001','00010','01100'],
    ':': ['0','1','1','0','1','1','0'], '°':['0110','1001','1001','0110'],
    'E': ['11111','10000','10000','11110','10000','10000','11111'],
    'Q': ['01110','10001','10001','10001','10101','10010','01101'],
}
font = FontBuilder(1000,isTTF=True)
glyphs = {'.notdef':TTGlyphPen(None).glyph()}
metrics = {'.notdef':(600,0)}
for char,rows in patterns.items():
    pen=TTGlyphPen(None)
    for y,row in enumerate(rows):
        for x,ink in enumerate(row):
            if ink=='0': continue
            left,top=x*100,(7-y)*100
            pen.moveTo((left,top));pen.lineTo((left+100,top))
            pen.lineTo((left+100,top-100));pen.lineTo((left,top-100));pen.closePath()
    glyphs[char]=pen.glyph();metrics[char]=((len(rows[0])+1)*100,0)
font.setupGlyphOrder(list(glyphs));font.setupCharacterMap({ord(c):c for c in patterns})
font.setupGlyf(glyphs);font.setupHorizontalMetrics(metrics)
font.setupHorizontalHeader(ascent=850,descent=-150)
font.setupNameTable({'familyName':'Town Dial','styleName':'Regular','psName':'TownDial-Regular'})
font.setupOS2(sTypoAscender=850,sTypoDescender=-150,usWinAscent=850,usWinDescent=150)
font.setupPost();font.font.flavor='woff2'
font.save(Path(__file__).resolve().parents[1]/'src/ui/town-dial.woff2')
