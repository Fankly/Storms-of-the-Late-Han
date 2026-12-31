using System;
using System.Linq;
using UnityEngine;
using static Han.Client.Desktop;
using static Han.Client.Palette;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        void PreviewEra(int number)
        {
            era=(number+Atlas.Eras.Length)%Atlas.Eras.Length; owner=0;
            var balance=JsonUtility.FromJson<Balance>(Resources.Load<TextAsset>("Han/Balance").text);
            preview=Campaign.Start(era,owner,balance);
            Go(Page.City,"begin");
        }
        void ChooseFaction(int faction,int site=0)
        {
            if(!Opening || faction<0)return;
            owner=faction;preview.player=faction;
            preview.view.selected=site>0?site:Game.Capital(faction);
            KeepVisible(preview.view.selected);
            Go(Page.City,"begin",false);
        }
        void BeginGame()
        {
            void StartCampaign()
            {
                try
                {
                    int capital=Game.Capital(owner);
                    var c=Campaign.Start(era,owner,preview.balance);
                    c.view.selected=capital; c.view.east=Atlas.At(capital).x*.44f;c.view.north=6.3f+(Atlas.At(capital).north-6.3f)*.44f;
                    c.view.zoom=1.29f;
                    Session.Begin(c);preview=null;audioCues.Play(Cue.Start);Go(Page.City,"military");
                }
                catch(Exception ex){Notify("未能开局。"+ex.Message,true);}
            }
            if(Session.Exists)
            {
                string old=Session.Game==null ? "无法读取的旧自动存档" : Session.Game.Date+" · "+Session.Game.Faction(Session.Game.player);
                Ask("替换当前进度","将用"+Game.Date+"的"+Game.Faction(owner)+"新局替换"+old+"。手动存档不会改变。","确认开局",StartCampaign);
            }
            else StartCampaign();
        }
        string Frontier(int n)
        {
            var known=Game.threats.FirstOrDefault(t=>t.to==n && Game.Viable(t));
            if(known!=null)return known.Description;
            var enemy=Atlas.Near(n).FirstOrDefault(k=>Game.City(k).owner!=Game.player);
            if(enemy!=0)
            {
                var road=Atlas.Link(n,enemy);
                string feature=road.land==Land.Pass ? "须过山关" : road.land==Land.River?"须渡河":road.land==Land.Bank?"可沿堤进军":"可直接出征";
                return Atlas.Name(enemy)+" · "+Game.Faction(Game.City(enemy).owner)+"，"+feature;
            }
            var near=Game.Own.FirstOrDefault(c=>Atlas.Near(c.id).Any(k=>Game.City(k).owner!=Game.player));
            return near==null ? "本城周边安定，可先经营城池" : "可调兵至前线"+near.Name+"，加强守备";
        }
        void KeepVisible(int n)
        {
            if(Stage==null || Fighting)return;
            var pt=Stage.Project(Diorama.Town(n));
            if(!Pad(MapArea,64,44).Contains(pt))CenterTown(n);
        }
        void CenterTown(int n)
        {
            var site=Atlas.At(n);if(site==null)return;
            var v=Game.view;
            v.east=site.x;v.north=site.north;v.zoom=Mathf.Max(1.53f,v.zoom);ClampCamera();redraw=true;
        }
        void FitMap()
        {
            var v=Game.view;v.east=0;v.north=6.3f;v.zoom=1;redraw=true;
        }
        void ClampCamera()
        {
            var view=Game.view;
            float t=1f/view.zoom;
            view.east=Mathf.Clamp(view.east,-16+13*t,16-13*t);
            view.north=Mathf.Clamp(view.north,-6.2f+10.2f*t,18.8f-10.2f*t);
        }
        void Zoom(float amount,Vector2 at)
        {
            var v=Game.view;float old=v.zoom;
            v.zoom=Mathf.Clamp(old*amount,1,2.57f);
            var delta=(at-MapArea.center)*Stage.WorldPerPoint*(1-old/v.zoom);
            v.east+=delta.x;v.north-=delta.y/Stage.Slope;ClampCamera();redraw=true;
        }
        void SelectTown(int n)
        {
            if(n<=0 || Auxiliary || Modal)return;
            var c=Game.City(n);
            if(Opening){ChooseFaction(c.owner,n);return;}
            if((page==Page.Target||page==Page.March) && Game.Free && n!=origin)
            {
                OpenMarch(n);return;
            }
            Game.view.selected=n; KeepVisible(n);Go(Page.City,Game.Free ? (c.owner==Game.player ? "military":"attack"):"pending");
        }
        void WorldMap()
        {
            UI.Grad(At(0,0,MapWidth+24,Opening?190:110),Fade(Deep,.67f),Fade(Deep,0));
            UI.Grad(At(0,H-165,MapWidth+24,165),Fade(Deep,0),Fade(Deep,.82f));
            UI.Grad(At(W-UI.Margin,0,UI.Margin,H),Fade(Deep,0),Fade(Deep,.36f),false);
            if(Opening)
            {
                UI.Grad(At(0,0,425,122),Fade(Deep,.565f),Fade(Deep,0),false);
                UI.Say(At(29,14,236,67),"汉末风暴",53,Fade(Deep,.65f),left,Face.Brush);
                UI.Say(At(27,11,236,67),"汉末风暴",53,Snow,left,Face.Brush);
                var seal=At(249,25,27,43);
                UI.Fill(seal,Hex(0xAF3822));UI.Shape(Pad(seal,2,2),Mark.Seal,Rice,.8f);
                UI.CenterText(At(250,28,25,18),"天",15,Snow,Face.Serif);UI.CenterText(At(250,45,25,18),"下",15,Snow,Face.Serif);
                UI.Line(31,87,33,Gold);UI.Say(At(73,74,240,25),"北 地 九 城    ·    山 河 图",13,Rice);
            }
            else InfoRail();
            var v=Game.view;
            if(v.layer!=2) FeatureLabels();
            foreach(var city in Game.cities.OrderBy(c=>c.id==v.selected?1:0))
            {
                int n=city.id;bool selected=n==v.selected;bool own=city.owner==Game.player;
                Vector3 world=Diorama.Town(n);
                var center=Stage.Project(world);
                float size=1/Stage.WorldPerPoint;
                if(center.x<10||center.x>MapWidth-4||center.y<58||center.y>H-44)continue;
                if(selected || (Opening && own))
                {
                    var r=Center(center,size*2.81f,size*1.74f);
                    UI.Shape(r,Mark.Ring,Fade(Deep,.62f),selected?4:2.5f);
                    UI.Shape(r,Mark.Ring,selected?Bright:Fade(Bright,.88f),selected?2.36f:1.3f);
                    if(selected)
                    {
                        UI.Shape(Center(new Vector2(center.x,center.y-size*1.33f),16,16),Mark.Diamond,Deep);
                        UI.Shape(Center(new Vector2(center.x,center.y-size*1.33f),11,11),Mark.Diamond,Bright);
                    }
                }
                if(v.layer==2 && !selected)continue;
                string faction=Game.Faction(city.owner);
                string title=city.Name;
                if(v.layer==1)title=own ? title+"  "+city.troops : title+"  "+(Atlas.Near(n).Any(k=>Game.City(k).owner==Game.player)?"约"+(int)Math.Round(city.troops/200.0)*200:"?");
                bool seat=Game.Capital(city.owner)==n;
                float width=Measure(title,16)+47+(seat?19:0);
                float px=Mathf.Clamp(center.x,width*.5f+4,MapWidth-width*.5f-6);
                var r1=At(px-width/2,center.y+size*.51f,width,29);
                if(r1.yMax>H-60)r1.y=center.y-size*1.01f-32;
                UI.Fill(OffsetBy(r1,1.5f,2.5f),Fade(Deep,.52f));
                UI.Fill(r1,selected?Bright:Fade(Dark,.967f));UI.Stroke(r1,selected ? Hex(0xFFEBAC):Fade(Gold,own?1:.7f),own?1.64f:.95f);
                Color fc=Banner(faction);
                UI.BannerMark(At(r1.x+3,r1.y-2,25,35),faction.Substring(0,1),fc);
                UI.Say(At(r1.x+34,r1.y,r1.width-35,29),title,16,selected?Deep:Snow,left,Face.Serif);
                if(seat)UI.Shape(At(r1.xMax-23,r1.y+6,17,17),Mark.Crown,selected?Red:Gold,1.47f);
                if(!Auxiliary)UI.Register("town."+n,r1,city.Name+" · "+faction,()=>SelectTown(n),faction+" · "+Game.Intelligence(city),true);
            }
            if(!Opening && Game.army!=null)
            {
                var p=War==null ? Diorama.Town(Game.army.To) : new Vector3(War.east,.07f,War.north);
                var rect=Center(Stage.Project(p)+Vector2.up*(-.93f/Stage.WorldPerPoint),36,36);
                UI.Fill(rect,Red);UI.Stroke(rect,Bright);UI.Shape(Pad(rect,5,5),Mark.Battle,Snow,2);
                if(!Auxiliary)UI.Register("point",rect,"军务",Pending,"查看当前军务",true);
            }
            if(Opening || !Auxiliary)
            {
                float y=Opening?116:95;
                UI.Shape(At(24,y,47,47),Mark.Ring,Fade(Deep,.67f),3.3f);
                UI.Shape(At(24,y,47,47),Mark.North,Bright,1.3f);
                UI.CenterText(At(30,y-21,35,22),"北",14,Snow,Face.Serif);
            }
        }
        void FeatureLabels()
        {
            foreach(var road in Atlas.Roads)
            {
                if(road.land==Land.Plain)continue;
                if(Game.view.zoom<1.25f && road.id!=47 && road.id!=7 && road.id!=10)continue;
                var v=Vector3.Lerp(Diorama.Town(road.a),Diorama.Town(road.b),road.crossing);
                var p=Stage.Project(v);
                string label=road.id==47?"散关":road.id==7?"南渡":road.id==49?"函谷关":road.feature;
                bool beside=road.id==7||road.id==47;
                p+=beside?new Vector2(-40,0):new Vector2(0,-26);
                if(p.x<35||p.x>MapWidth-35||p.y<90||p.y>H-122)continue;
                Rect r=Center(p,Measure(label,13)+12,21);
                UI.Fill(r,Fade(Deep,.668f));UI.CenterText(r,label,13,Rice,Face.Serif);
            }
        }
        void ZoomTools(float y)
        {
            float x=22;
            UI.Button("out",At(x,y,35,35),"",()=>Zoom(1/1.2f,MapArea.center),Tone.Night,Mark.Minus,"缩小地图");
            UI.Button("in",At(x+38,y,35,35),"",()=>Zoom(1.2f,MapArea.center),Tone.Night,Mark.Plus,"放大地图");
            UI.Button("fit",At(x+76,y,35,35),"",FitMap,Tone.Night,Mark.Target,"复位全图 · "+KeyName(Binding.Fit));
        }
        void InfoRail()
        {
            UI.Grad(At(0,0,W,61),Hex(0x1C4344),Dark);UI.Line(0,61,W,Gold,2);
            string f=Game.Faction(Game.player);
            UI.BannerMark(At(21,4,38,55),f.Substring(0,1),Banner(f));
            UI.Say(At(69,2,106,53),f,22,Snow,left,Face.Serif);
            UI.Say(At(163,1,157,56),Game.Date,19,Bright,left,Face.Serif);
            bool compact=W<1170;
            float xStart=compact?280:314, x=xStart;
            void Resource(Mark icon,string name,string count)
            {
                UI.Line(x-10,18,1,Fade(Gold,.4f),25);
                UI.Shape(At(x,19,21,21),icon,Gold,1.65f);UI.Say(At(x+28,2,36,55),name,14,Rice);
                UI.Say(At(x+(compact?50:57),2,85,55),count,compact?16:18,Snow);
                x+=Mathf.Clamp((W-xStart-296)/4,108,148);
            }
            Resource(Mark.Coin,"金",Game.Own.Sum(c=>c.gold).ToString());
            Resource(Mark.Rice,"粮",Game.Own.Sum(c=>c.grain).ToString());
            if(W>1080)Resource(Mark.Home,"城",Game.Own.Count()+" / 9");
            Resource(Mark.Scroll,"令",Game.orders+" / 3");
            UI.Button("journal",At(W-285,12,105,36),"纪事",()=>Go(Page.Log),Tone.Night,Mark.Book);
            UI.Button("intel",At(W-173,12,105,36),"军情",()=>Go(Page.Intel),Tone.Night,Mark.Flag);
            UI.Button("options",At(W-61,12,40,36),"",()=>Utility(Page.Options),Tone.Night,Mark.Gear,"设置与存档");
        }
        void EraToolbar()
        {
            if(Auxiliary)return;
            float y=H-88;
            var bar=At(21,y,MapWidth-40,68);
            UI.Fill(bar,Fade(Deep,.925f));UI.Stroke(bar,Fade(Gold,.9f));
            float slot=(bar.width-18)/7;
            for(int i=0;i<7;i++)
            {
                int n=i;var sample=Atlas.Eras[i];var r=At(bar.x+9+i*slot,y+6,slot,56);
                bool active=i==era;
                if(active)
                {
                    UI.Grad(r,Hex(0xEDD296),Hex(0xD0AB68));UI.Stroke(r,Bright,1.5f);
                    UI.Shape(Center(new Vector2(r.center.x,y+3),10,10),Mark.Diamond,Bright);
                }
                else if(i>0)UI.Line(r.x,y+16,1,Fade(Gold,.3f),35);
                UI.CenterText(At(r.x,y+6,r.width,30),sample.year+" 年",18,active?Deep:Bright,Face.Serif);
                UI.CenterText(At(r.x,y+34,r.width,24),sample.title,14,active?Ink:Rice);
                UI.Register("era."+i,r,sample.title,()=>PreviewEra(n),"预览 "+sample.year+" 年 "+sample.month+" 月 · "+sample.title);
            }
            ZoomTools(H-136);
            UI.Button("options",At(MapWidth-58,21,38,36),"",()=>Utility(Page.Options),Tone.Night,Mark.Gear,"设置与存档");
            if(Session.Game!=null)UI.Button("return",At(MapWidth-187,21,120,36),"返回原局",Back,Tone.Night,Mark.Replay);
        }
        void OpeningPanel()
        {
            help="点城池选择势力，或用左右键切换年代、上下键切换势力";
            UI.Paper(panel);
            var hd=Pad(At(panel.x,panel.y,panel.width,128),6,6);
            UI.Night(hd);
            UI.Shape(At(hd.x+1,hd.yMax-67,hd.width-2,66),Mark.Mountain,Fade(Deep,.418f));
            UI.Shape(At(hd.xMax-106,hd.y+12,92,48),Mark.Cloud,Fade(Gold,.16f),1);
            UI.Say(At(hd.x+19,hd.y+9,hd.width-28,32),Game.Era.year+" 年  ·  "+Game.month+" 月",17,Bright,left,Face.Serif);
            UI.Say(At(hd.x+16,hd.y+40,hd.width-30,60),Game.Era.title,43,Snow,left,Face.Brush);
            float inset=panel.width<342?18:23;
            body=At(panel.x+inset,panel.y+137,panel.width-2*inset,panel.height-229);
            footer=At(X,panel.yMax-71,B,48);
            UI.BeginScroll(At(panel.x+9,Y-4,panel.width-18,body.height+6));
            float y=Heading("选择势力",Y,Game.Era.factions.Length+" 方势力");
            int count=Game.Era.factions.Length;
            float step=Mathf.Clamp((body.height-222)/count,43,62);
            for(int i=0;i<count;i++)
            {
                int k=i;
                var r=Full(y,step-5);bool active=owner==k;
                string f=Game.Faction(i);
                if(active){UI.Grad(r,Jade,Ink,false);UI.Stroke(Pad(r,2,2),Fade(Gold,.72f));}
                else { UI.Fill(r,Fade(Snow,.44f));UI.Stroke(r,Fade(Hex(0xAB905E),.44f)); }
                UI.BannerMark(At(X+10,y+1,28,Mathf.Min(43,step-4)),f.Substring(0,1),Banner(f));
                UI.Say(At(X+49,y,B*.32f,r.height),f,18,active?Snow:Ink,left,Face.Serif);
                UI.Say(At(X+116,y,B-177,r.height),Atlas.Name(Game.Capital(i)),15,active?Rice:Quiet);
                UI.Say(At(X+B-92,y,61,r.height),Game.cities.Count(c=>c.owner==k)+" 城",14,active?Bright:Quiet,right);
                if(active)UI.Shape(At(X+B-26,r.center.y-8,16,16),Mark.Check,Bright,2);
                UI.Register("faction."+i,r,"选择"+f,()=>ChooseFaction(k),"治所"+Atlas.Name(Game.Capital(i))+" · "+string.Join("、",Game.cities.Where(c=>c.owner==k).Select(c=>c.Name)));
                y+=step;
            }
            y+=8;UI.Rule(X,y,B);y+=9;
            int home=Game.Capital(owner);var city=Game.City(home);
            y=Heading(city.Name+" · 治所",y,Atlas.At(home).province+"  "+Atlas.At(home).county);
            y=Pair("可用武将",string.Join("   ",Game.Here(home).Select(o=>o.name)),y);
            y=Pair("驻军",city.troops+" 兵",y);
            y=Pair("本城钱粮",city.gold+" 金    "+city.grain+" 粮",y);
            y=Heading("边境军情",y+6);
            y=Paragraph(Frontier(home),y,Red,15);
            Finish(y);UI.Rule(X,Floor-13,B);
            Primary("begin","开启新局",BeginGame,"执掌"+Game.Faction(owner)+"，从"+city.Name+"开始");
        }
        void WorldToolbar()
        {
            ZoomTools(H-58);
            float y=H-58;
            UI.Button("home",At(141,y,85,35),"治所",()=>{int n=Game.Capital(Game.player);if(n!=0){Go(Page.City); SelectTown(n);CenterTown(n);}},Tone.Night,Mark.Home,"定位治所 · "+KeyName(Binding.Home));
            UI.Button("layer",At(234,y,88,35),new[]{"势力","兵力","地形"}[Game.view.layer],()=>{Game.view.layer=(Game.view.layer+1)%3;redraw=true;},Tone.Night,Mark.Path,"切换势力、兵力、地形图层");
            UI.Button("cities",At(330,y,83,35),"城池",()=>Go(Page.Ledger),Tone.Night,Mark.Scroll);
            if(Game.Free)
            {
                if(MapWidth>704)UI.Button("undo",At(MapWidth-271,y,92,35),"回退",Undo,Tone.Night,Mark.Replay,"回退一步 · "+KeyName(Binding.Undo));
                UI.Button("end",At(MapWidth-168,y-5,150,43),"结束本月",EndMonth,Tone.Confirm,Mark.Arrow,"结月 · "+KeyName(Binding.End));
            }
            else if(Game.army!=null)UI.Button("current",At(MapWidth-178,y-5,162,43),TaskName,Pending,Tone.Confirm);
        }
    }
}
