"""Rebuild the static UI subsets from the OFL fonts in google/fonts, with fontTools."""
from pathlib import Path
from sys import argv
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]
source = Path(argv[1])
output = root/'Client/Assets/Resources/Han/Fonts'
text = ''.join(chr(c) for c in range(32,127)) + '①②③④⑤⑥⑦⑧⑨＋－×÷·、。…，！？（）：→←↔↑↓￥％「」【】 /—–−　'
for folder in ['Game', 'Client/Assets/Han', 'docs']:
    for file in (root/folder).rglob('*'):
        if file.suffix in ('.cs','.md'):
            text += file.read_text(encoding='utf-8')
for family,weight,name in [('notosanssc',500,'Script'),('notoserifsc',700,'Inscription'),('mashanzheng',None,'Brush')]:
    font=TTFont(source/(family+'.ttf'),recalcTimestamp=False)
    needed=set(ord(ch) for ch in text if ord(ch)>=32)
    if weight is None:
        needed={ord(c) for c in '汉末风暴天下大势黄巾风起群雄并许都新局河北争锋江上云中称王三分天统胜败捷战报守城撤军出征东南西刘张曹蜀魏袁董吕何公马赵州备诸葛亮平原大地弓骑步军令纪事' }
    print(family,len(needed),'glyphs requested, missing CJK', ''.join(chr(k) for k in sorted(needed-set(font.getBestCmap())) if 0x4e00<=k<=0x9fff))
    options=subset.Options();options.layout_features=[];options.name_IDs=['*'];options.name_languages=['*'];options.hinting=True
    sub=subset.Subsetter(options);sub.populate(unicodes=needed);sub.subset(font)
    if weight: instantiateVariableFont(font,{'wght':weight},inplace=True)
    for record in font['name'].names:
        if record.nameID in (1,3,4,6,16,17):
            record.string=('Han'+name if record.nameID!=17 else 'Regular').encode(record.getEncoding())
    font.save(output/('Han'+name+'.ttf'))
