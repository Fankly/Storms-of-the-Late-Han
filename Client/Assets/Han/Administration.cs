using System;
using System.Linq;
using UnityEngine;
using static Han.Client.Desktop;
using static Han.Client.Palette;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        int origin,destination,route,troops;
        string officer;
        Duty duty;
        int[][] available = Array.Empty<int[]>();
        int[] PathChosen => available.Length>0 ? available[route] : null;
        Officer Executor => Game.Here(origin).FirstOrDefault(o=>o.name==officer);
        bool Defending => Game.army!=null && Game.army.owner!=Game.player;
        string TaskName => Game.pending!=null ? (Game.pending.occupation ? "查看占领报告":"查看战报") : Game.continuing ? "整队行军" : "返回战场";
        void WorldPanel()
        {
            switch(page)
            {
                case Page.Civic:CivicPanel();break;
                case Page.Target:TargetPanel();break;
                case Page.March:MarchPanel();break;
                case Page.Officers:case Page.Ledger:case Page.Log:case Page.Intel:RecordsPanel();break;
                case Page.Dispatch:case Page.Report:case Page.Debrief:case Page.Continue:ResultsPanel();break;
                default:CityPanel();break;
            }
        }
        void Pending()
        {
            if(Game.pending!=null)Go(Page.Report,"acceptReport");
            else if(Game.continuing) Go(Page.Continue,"advance");
            else if(War!=null)Switch(true);
        }
        void EndMonth()
        {
            if(!Game.Free){Notify("请先办完当前军务",true);return;}
            string threats=string.Join("\n",Game.threats.Where(Game.Viable).Select(t=>t.Description));
            if(threats.Length==0)threats="本月没有已知来袭。";
            Ask("结束 "+Game.Date,"尚余 "+Game.orders+" 道政令，下月恢复到 3 道。\n预计收入 "+Game.Own.Sum(c=>c.Income)+" 金，粮食净变动 "+Signed(Game.Own.Sum(c=>c.FoodBalance))+"。\n"+threats,"确认结月",()=>
            {
                if(!Change(g=>g.EndMonth(),false,Cue.Next))return;
                if(Game.army!=null){CenterTown(Game.army.To);Go(Game.pending!=null?Page.Report:Game.continuing?Page.Continue:Page.Dispatch);}
                else {Go(Page.City);Notify(Game.threats.Count>0?Game.threats[0].Description:"进入 "+Game.Date+"，武将与政令已恢复");}
            });
        }
        static string Signed(int n) => n>0?"+"+n:n.ToString();
        void ReadyOrigin(int n)
        {
            origin=n; officer=(Game.Ready(n)??Game.Here(n).FirstOrDefault())?.name;
        }
        void OpenCivic(Duty act)
        {
            ReadyOrigin(Game.view.selected);duty=act;Go(Page.Civic,"duty."+(int)duty);
        }
        void OpenTargets()
        {
            ReadyOrigin(Game.view.selected);Go(Page.Target);
        }
        void RoutesTo(int n)
        {
            destination=n;
            var paths=Game.Own.Where(c=>c.id!=n).SelectMany(c=>Game.Routes(c.id,n)).OrderBy(p=>p.Length).ToArray();
            var first=paths.FirstOrDefault(p=>Game.Ready(p[0])!=null && Game.City(p[0]).troops>0)??paths.FirstOrDefault();
            if(first==null)
            {
                var home=Game.Capital(Game.player);
                Notify(home==0 ? "暂无可用出发城" : Game.Blocker(home,n),true);return;
            }
            ReadyOrigin(first[0]);OpenMarch(n);
        }
        void OpenMarch(int n)
        {
            if(origin==n){Notify("请选择另一座城",true);return;}
            if(Game.Routes(origin,n).Count==0){Notify(Game.Blocker(origin,n),true);return;}
            destination=n;
            available=Game.Own.Where(c=>c.id!=n).SelectMany(c=>Game.Routes(c.id,n)).OrderBy(p=>p[0]!=origin).ThenBy(p=>p.Length).ToArray();
            ChoosePath(0);Go(Page.March,"send");
        }
        void ChoosePath(int index)
        {
            route=(index+available.Length)%available.Length;
            int from=PathChosen[0];
            if(from!=origin || officer==null)ReadyOrigin(from);
            troops=Math.Min(3000,Game.City(origin).troops);
            Game.view.selected=origin;
            if(PathChosen.Length>1)FitMap();
            redraw=true;
        }
        void CityPanel()
        {
            City c=Selected; bool own=c.owner==Game.player;
            string f=Game.Faction(c.owner);
            var s=Atlas.At(c.id);
            bool busy=Game.army!=null; bool over=!string.IsNullOrEmpty(Game.outcome);
            Frame(c.Name+"   "+f,s.province+" · "+s.county+(Game.Capital(c.owner)==c.id?"    /    治所":""),busy||over?1:2,false);
            float y=Y;
            if(busy)
            {
                y=Heading(Game.closing?"月结暂停":"军务待办",y);
                y=Paragraph(Game.pending?.headline??(War==null?"行军暂停":War.place+" · 第 "+War.round+" 轮 · "+(War.HumanTurn?"我军行动":"敌军行动")),y,Red);
            }
            if(over) {y=Heading(Game.outcome,y);y=Paragraph("本局已结束，可查阅纪事或另选年代。",y,Red);}
            if(own)
            {
                y=Heading("本城军备",y,"本月");
                string[] names={"驻军","金","粮"};int[] nums={c.troops,c.gold,c.grain};
                Mark[] marks={Mark.Shield,Mark.Coin,Mark.Rice};
                for(int i=0;i<3;i++)
                {
                    var r=Col(y,i,3,67,6);UI.Fill(r,Fade(Snow,.52f));UI.Stroke(r,Fade(Gold,.68f));
                    UI.Shape(At(r.center.x-24,r.y+9,16,16),marks[i],Red,1.3f);
                    UI.Say(At(r.center.x-3,r.y+3,42,27),names[i],13,Quiet);
                    UI.CenterText(At(r.x,r.y+26,r.width,36),nums[i].ToString(),21,Ink,Face.Serif);
                }
                y+=74;
                y=Pair("城防   "+c.walls,"训练   "+c.drill,y);
                y=Pair("月收入  +"+c.Income+" 金","粮食  "+Signed(c.FoodBalance),y);
                y+=7;UI.Rule(X,y,B);y+=8;
                y=Heading("在城武将",y,Game.Here(c.id).Count(o=>!o.used)+" 人可用");
                foreach(var o in Game.Here(c.id))
                {
                    UI.Shape(At(X+1,y+5,16,16),Mark.Person,o.used?Quiet:Jade,1.42f);
                    UI.Say(At(X+26,y,B-26,26),o.name,16,Ink);UI.Say(Full(y,26),o.used?"已行动":"待命",14,o.used?Quiet:Jade,right);y+=27;
                }
                if(!Game.Here(c.id).Any())y=Paragraph("城内无将，可由己方邻城调遣。",y,Red);
                y=Heading("军情",y+9);y=Paragraph(Frontier(c.id),y,Red);
                if(Game.Free)
                {
                    foreach(var k in Atlas.Near(c.id))
                    {
                        int to=k;bool allied=Game.City(to).owner==Game.player;
                        string caption=(allied?"调遣":"出征")+"  ·  "+Atlas.Name(to);
                        UI.Button("front."+k,Full(y,34),caption,()=>{ReadyOrigin(c.id);OpenMarch(to);},Tone.Paper,allied?Mark.Path:Mark.Sword,
                            Atlas.Link(c.id,to).feature+" · "+Game.Intelligence(Game.City(to)),15);y+=39;
                    }
                }
            }
            else
            {
                y=Heading("最近侦报",y,Game.Date);y=Pair("驻军",Game.Intelligence(c),y,Red);
                y=Pair("城防与储粮","未掌握",y);
                y=Heading("可出发的己城",y+12);
                int found=0;
                foreach(var town in Game.Own)
                {
                    var paths=Game.Routes(town.id,c.id);
                    if(paths.Count==0)continue;
                    int n=town.id;found++;
                    var last=paths[0];var road=Atlas.Link(last[last.Length-2],c.id);
                    UI.Button("from."+n,Full(y,38),town.Name+"   ·   "+road.Approach(last[last.Length-2])+"入城",()=>
                    {
                        if(!Game.Free){Notify("当前军务未完",true);return;}
                        ReadyOrigin(n);OpenMarch(c.id);
                    },Tone.Paper,Mark.Sword,"驻军 "+town.troops+" · "+road.feature);y+=45;
                }
                if(found==0 && !over)y=Paragraph(Game.Blocker(Game.Capital(Game.player),c.id),y,Red);
                y=Heading("邻接道路",y+7);
                foreach(int k in Atlas.Near(c.id))y=Pair(Atlas.Name(k),Atlas.Link(c.id,k).feature,y);
            }
            Finish(y);
            if(over)Primary("reopen","另选年代",()=>PreviewEra(Game.era));
            else if(busy)Primary("pending",TaskName,Pending);
            else if(own)
            {
                UI.Button("govern",Col(Floor,0,2,39),"内政",()=>OpenCivic(Duty.Farm),Tone.Active,Mark.Scroll,"开垦、通商、筑城、募兵或训练");
                UI.Button("officers",Col(Floor,1,2,39),"武将",()=>Go(Page.Officers),Tone.Paper,Mark.Person);
                Primary("military","调遣与出征",OpenTargets,"比较路线、出兵数和留守兵力",y:Floor+47);
            }
            else
            {
                UI.Button("ourhome",Full(Floor,38),"回到己方治所",()=>SelectTown(Game.Capital(Game.player)),Tone.Paper,Mark.Home);
                Primary("attack","选择进军路线",()=>RoutesTo(c.id),y:Floor+47);
            }
        }
        float OfficerPicker(float y)
        {
            var all=Game.Here(origin).ToArray();
            if(all.Length==0)return Paragraph(Campaign.NoOfficer,y,Red);
            int columns=Math.Min(3,all.Length);
            for(int i=0;i<all.Length;i++)
            {
                var o=all[i];var r=Col(y+40*(i/columns),i%columns,columns,34,5);
                UI.Button("officer."+o.name,r,o.name,()=>{if(o.used){Notify(o.name+"本月已行动，请换人或等下月",true);return;}officer=o.name;redraw=true;},o.used?Tone.Disabled:officer==o.name?Tone.Active:Tone.Paper,
                    help:o.used?"本月已行动，可换人或等下月":"由"+o.name+"执行",size:15);
            }
            return y+40*((all.Length+columns-1)/columns);
        }
        void CivicPanel()
        {
            var c=Game.City(origin);
            Frame(c.Name+" · 政令","本城 "+c.gold+" 金  /  "+c.grain+" 粮    ·    余 "+Game.orders+" 令",3);
            float y=Heading("执行武将",Y);y=OfficerPicker(y);
            y=Heading("内政与军备",y+5);
            for(int i=0;i<5;i++)
            {
                int k=i;var act=(Duty)i;var test=Game.Policy(origin,act,Executor);
                string text=Campaign.Duties[i];var r=Full(y,37);
                bool active=act==duty;
                UI.Fill(r,active?Jade:Fade(Snow,.56f));UI.Say(Pad(r,10,0),text,17,active?Snow:Ink,left,Face.Serif);
                UI.Say(Pad(r,9,0),new[]{"月产粮 +96","月收入 +40","城防 +10","驻军 +800","训练 +10"}[i],15,active?Bright:Quiet,right);
                UI.Register("duty."+i,r,text,()=>{duty=(Duty)k;redraw=true;},test.error??test.effect);y+=42;
            }
            var q=Game.Policy(origin,duty,Executor);
            Finish(y);
            UI.CenterText(Full(Floor,26),q.effect,15,Jade);
            string cost="消耗 1 令   "+q.gold+" 金"+(q.grain>0?"   "+q.grain+" 粮":"");
            UI.CenterText(Full(Floor+27,25),cost,15,Ink);
            string after="余 "+(c.gold-q.gold)+" 金   "+(c.grain-q.grain)+" 粮   "+(Game.orders-1)+" 令";
            UI.CenterText(Full(Floor+53,29),q.error??after,14,q.Allowed?Quiet:Red);
            Primary("enact","确认"+Campaign.Duties[(int)duty],()=>
            {
                if(!Change(g=>g.Govern(origin,duty,g.Here(origin).FirstOrDefault(o=>o.name==officer)),true))return;
                Go(Page.City,"govern");Notify(officer+"完成"+Campaign.Duties[(int)duty]+"  ·  "+q.effect);
            },error:q.error,y:Floor+91);
        }
        void TargetPanel()
        {
            var c=Game.City(origin);
            Frame("选择目的地",c.Name+"出发 · "+c.troops+" 兵  /  "+c.grain+" 粮",1);
            float y=Heading("可从地图点选城池",Y,"途经己城");
            var options=Game.cities.Where(t=>t!=c).OrderBy(t=>Game.Routes(origin,t.id).Count==0).ThenBy(t=>t.owner==Game.player).ThenBy(t=>Game.Routes(origin,t.id).FirstOrDefault()?.Length??99);
            foreach(var target in options)
            {
                int n=target.id;bool ours=target.owner==Game.player;var paths=Game.Routes(origin,n);
                bool ok=paths.Count>0;string denied=ok?null:Game.Blocker(origin,n);
                var r=Full(y,47);UI.Fill(r,ok?Fade(Snow,.62f):Fade(Quiet,.084f));
                UI.BannerMark(At(X+7,y+5,24,33),Game.Faction(target.owner).Substring(0,1),Banner(Game.Faction(target.owner)));
                UI.Say(At(X+41,y,99,47),target.Name,17,ok?Ink:Quiet,left,Face.Serif);
                string label=ok ? (paths[0].Length-1)+" 段 · "+(ours?"调遣":"出征"):"途中有敌城";
                UI.Say(Pad(r,12,0),label,14,ok?(ours?Jade:Red):Quiet,right);
                UI.Register("target."+n,r,target.Name,()=>OpenMarch(n),denied??(Game.Intelligence(target)+" · "+paths.Count+" 条可行路线"));y+=53;
                if(ok && defaultFocus==null) defaultFocus="target."+n;
            }
            Finish(y);UI.Button("cancel",Full(Floor,44),"取消",Back,Tone.Active);
        }
        static string ApproachHint(Road r)
        {
            switch(r.land)
            {
                case Land.Pass:return "狭口仅容一队，步兵可固守，弓兵可借坡地。";
                case Land.Bank:return "沿堤直抵城门，无需渡河，骑兵可先抢占空地。";
                case Land.River:return "主桥快，易受阻。浅滩较慢，骑兵消耗更多。";
                default:return "平地开阔，骑兵可绕行，步兵适合扼守城门。";
            }
        }
        void MarchPanel()
        {
            var from=Game.City(origin);var to=Game.City(destination);
            bool allied=to.owner==Game.player;
            var path=PathChosen;int before=path[path.Length-2];var road=Atlas.Link(before,to.id);
            Frame((allied?"调遣":"出征")+" · "+to.Name,from.Name+"出发  ·  "+from.troops+" 兵  /  "+from.grain+" 粮",3);
            float y=Heading("出发城与路线",Y,(route+1)+" / "+available.Length);
            string description=string.Join(" → ",path.Select(Atlas.Name));
            if(available.Length>1)
            {
                UI.Button("route.prev",At(X,y,35,36),"<",()=>ChoosePath(route-1),Tone.Active,help:"上一条来路");
                UI.CenterText(At(X+38,y,B-76,36),from.Name+" 至 "+to.Name,16,Ink,Face.Serif);
                UI.Button("route.next",At(X+B-35,y,35,36),">",()=>ChoosePath(route+1),Tone.Active,help:"换出发城或进军方向");y+=43;
            }
            if(available.Length==1 || path.Length>2)y=Paragraph(description,y,Ink);
            if(path.Length>2)y=Paragraph(string.Join("  ·  ",path.Skip(1).Select((n,i)=>Atlas.Link(path[i],n).feature)),y,Quiet,14);
            y=Pair(road.Code+"  "+road.feature,road.Approach(before)+"来路",y,Jade,15);
            if(!allied)y=Paragraph(ApproachHint(road),y,Quiet,14);
            y=Heading("领军武将",y+1);y=OfficerPicker(y);
            y=Heading("出动兵力",y+2,"每次增减 500");
            void Size(int n){troops=Mathf.Clamp(n,Math.Min(1,from.troops),from.troops);redraw=true;}
            UI.Button("less",At(X,y,40,37),"",()=>Size(troops-500),Tone.Active,Mark.Minus,"减少 500 兵");
            UI.CenterText(At(X+41,y,B-82,36),troops+" 兵",22,Ink,Face.Serif);
            UI.Button("more",At(X+B-40,y,40,37),"",()=>Size(troops+500),Tone.Active,Mark.Plus,"增加 500 兵");y+=42;
            for(int i=0;i<3;i++)
            {
                int n=Math.Min(from.troops,i==2?from.troops:(i+2)*1000);
                UI.Button("size."+i,Col(y,i,3,30),i==2?"全部":((i+2)*1000).ToString(),()=>Size(n),troops==n?Tone.Active:Tone.Paper,help:"出动 "+n+" 兵，留守 "+(from.troops-n),size:14);
            }
            y+=38;
            var q=Game.March(path,troops,Executor);
            if(!allied)
            {
                y=Heading("胜后调遣与退路",y);
                y=Paragraph("若胜可接通 "+Game.Connected(to.id,Game.player)+"。可撤至"+Atlas.Name(before)+"，城内库存未掌握。",y,Ink,14);
            }
            var danger=Game.threats.FirstOrDefault(t=>Game.Viable(t) && (t.to==origin || t.to==before));
            if(danger!=null)y=Paragraph(danger.Description+(danger.from==destination?"，途中会遭拦截。":"。"),y,Red,14);
            if(troops==from.troops)y=Paragraph("全军出动后，出发城将没有驻军。",y,Red);
            Finish(y);
            string intel=allied?to.Name+"将有 "+(to.troops+troops)+" 兵":to.Name+"守军  "+Game.Intelligence(to);
            UI.CenterText(Full(Floor,25),intel,15,allied?Jade:Red);
            string reserve=from.Name+"留守 "+(from.troops-troops)+" 兵    余粮 "+(from.grain-q.grain);
            UI.CenterText(Full(Floor+27,25),reserve,15,troops==from.troops?Red:Ink);
            UI.CenterText(Full(Floor+53,29),q.error??("预付 "+q.grain+" 粮 · 扣 1 令，余 "+Math.Max(0,Game.orders-1)+" 令"),14,q.Allowed?Quiet:Red);
            Primary("send",allied?"确认调遣":"确认出征",()=>
            {
                if(!Change(g=>g.Send(path,troops,g.Here(origin).FirstOrDefault(o=>o.name==officer)),allied))return;
                if(allied){Go(Page.City);KeepVisible(destination);Notify(officer+"已率 "+troops+" 兵进驻"+to.Name);}
                else {CenterTown(destination);Go(Game.pending!=null?Page.Report:Game.continuing?Page.Continue:Page.Dispatch);}
            },allied?"调遣后武将本月不能再行动":"预付的军粮在撤回时不退还",q.error,Floor+91);
        }
    }
}
