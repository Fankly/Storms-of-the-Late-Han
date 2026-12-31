using System;
using System.Linq;
using UnityEngine;
using static Han.Client.Desktop;
using static Han.Client.Palette;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        void RecordsPanel()
        {
            string caption=page==Page.Ledger?"城池一览":page==Page.Officers?"武将名册":page==Page.Intel?"军情":"大事纪";
            Frame(caption,Game.Faction(Game.player)+" · "+Game.Date,1);
            float y=Y;
            void TownRow(City c,string info)
            {
                int n=c.id;var r=Full(y,43);UI.Fill(r,n==Game.view.selected?Fade(Gold,.32f):Fade(Snow,.57f));
                UI.BannerMark(At(X+6,y+3,25,34),Game.Faction(c.owner).Substring(0,1),Banner(Game.Faction(c.owner)));
                UI.Say(At(X+41,y,B-41,43),c.Name,16,Ink,left,Face.Serif);UI.Say(Pad(r,10,0),info,14,Quiet,right);
                UI.Register("locate."+n,r,c.Name,()=>{SelectTown(n);CenterTown(n);},"定位"+c.Name); y+=49;
            }
            if(page==Page.Ledger)
            {
                y=Heading("辖城 "+Game.Own.Count()+" / "+Atlas.Sites.Length,y,"在城 "+Game.Own.Sum(s=>s.troops)+" 兵");
                foreach(var c in Game.cities.OrderBy(c=>c.owner!=Game.player))TownRow(c,Game.Intelligence(c));
            }
            else if(page==Page.Officers)
            {
                foreach(var c in Game.Own)
                {
                    TownRow(c,Game.Here(c.id).Count(o=>!o.used)+" 人可用");
                    foreach(var o in Game.Here(c.id))y=Pair(o.name,o.used?"本月已行动":"待命",y);
                    y+=7;
                }
                if(Game.army?.owner==Game.player)y=Pair(Game.army.general,"领军在外",y);
                var captured=Game.officers.Where(o=>o.owner==Game.player && o.city==0 && o.name!=Game.army?.general);
                foreach(var o in captured)y=Pair(o.name,"被俘",y);
            }
            else if(page==Page.Intel)
            {
                y=Heading("来袭军情",y);
                if(!Game.threats.Any(Game.Viable))y=Paragraph(Game.army==null?"暂无已知来袭。可沿己方道路调遣。":"请优先处理当前军务。",y,Quiet);
                foreach(var t in Game.threats.Where(Game.Viable))
                {
                    y=Paragraph(t.Description,y,Red);TownRow(Game.City(t.to),"查看防务");
                }
                y=Heading("接壤城池",y+6);
                foreach(var c in Game.cities.Where(c=>c.owner!=Game.player&&Atlas.Near(c.id).Any(n=>Game.City(n).owner==Game.player)))TownRow(c,Game.Intelligence(c));
                y=Heading("我军兵力",y+6);
                y=Pair("辖城守军",Game.Own.Sum(c=>c.troops)+" 兵",y);
                if(Game.army!=null)y=Pair("参战",(War?.Strength(War.humanAttacks)??Game.army.troops)+" 兵",y);
            }
            else
            {
                if(Game.last!=null){UI.Button("last",Full(y),"上次战报 · "+Game.last.headline,()=>Go(Page.Debrief),Tone.Active);y+=51;}
                foreach(string item in Game.journal){y=Paragraph(item,y,Ink);UI.Rule(X,y,B);y+=9;}
            }
            Finish(y);Primary("return","返回城池",Back);
        }
        void ResultsPanel()
        {
            if(page==Page.Dispatch)
            {
                var b=War;var a=Game.army;var defending=Game.Faction(Game.City(a.To).owner);
                Frame(b.place+" · "+(b.field?"遭遇战":Defending?"守城":"攻城"),a.Last.Code+"  /  "+a.Last.feature+"  /  "+a.Last.Approach(a.From)+"来军",1);
                float y=Heading(b.humanAttacks?"我军主攻":"我军防守",Y,b.limit+" 轮时限");
                y=Pair("攻 · "+Game.Faction(a.owner),a.general+"  "+b.Strength(true)+" 兵",y,Defending?Red:Jade);
                y=Pair("守 · "+defending,b.Living(false).First().officer+"  "+b.Strength(false)+" 兵",y,Defending?Jade:Red);
                y=Heading("地势与部署",y+8);
                if(!b.field)y=Pair("守方城防",b.walls.ToString(),y);
                y=Paragraph(ApproachHint(a.Last),y,Ink);
                y=Heading("胜负条件",y+2);
                y=Paragraph("攻方先动。击溃对手，或由同一队连续 "+b.rules.hold+" 个攻方回合末占住"+(b.field?"通道":"内城")+"。守军坚持到最后一轮即可获胜。",y,Ink);
                int fallback=Game.RetreatTo(b.humanAttacks);
                y=Pair("我军退路",fallback>0 ? Atlas.Name(fallback):"无相邻己城",y,Red);
                y=Pair("攻方已耗军粮",a.grain.ToString(),y);Finish(y);
                Primary("fight",Defending?"指挥守军":"进入战场",()=>Switch(true));
            }
            else if(page==Page.Continue)
            {
                var a=Game.army;
                Frame("整队行军",a.general+"  /  "+a.troops+" 兵",2);
                float y=Paragraph(Game.intercept!=null || Defending ? "战场生成中断，可重新布阵。" : "当前部队仍在途中。可继续前进，也可整队返回出发城。",Y,Ink);
                y=Pair("目的地",Atlas.Name(a.To),y);y=Pair("已扣军粮",a.grain+" 粮",y);Finish(y);
                if(!Defending && Game.intercept==null)
                    UI.Button("recall",Full(Floor,38),"整队撤回"+Atlas.Name(a.Start),()=>{if(Change(g=>g.ResumeMarch(false)))Go(Page.City);});
                Primary("advance","继续行军",()=>
                {
                    if(!Change(g=>g.ResumeMarch(true)))return;
                    Go(Game.pending!=null?Page.Report:War!=null?Page.Dispatch:Page.Continue);
                },y:Floor+46);
            }
            else
            {
                bool reviewing=page==Page.Debrief;
                var r=reviewing?Game.last:Game.pending;
                Frame(r.headline,(reviewing?"已结算":"待确认")+"   /   "+(r.field?"野战":r.occupation?"占领报告":"战报"),reviewing?2:1);
                float y=Heading(r.reason,Y,r.won?"胜":"失利");
                y=Pair("攻方损失",r.attackLoss+" 兵",y,Red);
                y=Pair("守方损失",r.defenseLoss+" 兵",y,Red);
                y=Pair("我军已耗粮",r.cost+" 粮",y);
                if(!r.field)y=Pair(Atlas.Name(r.target),Game.Faction(r.before)+" → "+Game.Faction(r.after),y,Jade);
                y=Heading("余部与去向",y+8);y=Paragraph(r.details,y,Ink);
                if(!reviewing)
                {
                    y=Paragraph(Game.closing ? "确认后续办月结。" : r.field && r.won ? "确认后可决定是否继续进军。" : "确认后回到本月，已耗军粮不再扣除。",y,Quiet);
                }
                else if(Game.City(r.focus)?.owner==Game.player)
                {
                    var c=Game.City(r.focus);
                    y=Heading(c.Name+" · 当前",y);
                    y=Pair("驻军",c.troops+" 兵",y);y=Pair("钱粮",c.gold+" 金  "+c.grain+" 粮",y);
                    string note=Game.Policy(c.id,Duty.Fortify,Game.Ready(c.id)).error;
                    y=Paragraph(note??"可继续经营本城，或查看已接通的调遣路线。",y,Jade);
                }
                Finish(y);
                if(reviewing)
                {
                    if(Game.Free && Game.City(r.focus)?.owner==Game.player)
                        UI.Button("newroutes",Full(Floor,38),"查看调遣路线",()=>{Game.view.selected=r.focus;OpenTargets();},Tone.Active,Mark.Path);
                    Primary("seeCity","查看"+Atlas.Name(r.focus),()=>{SelectTown(r.focus);CenterTown(r.focus);},y:Floor+47);
                }
                else Primary("acceptReport",r.occupation?"确认占领结果":"确认战报",()=>
                {
                    if(!Change(c=>c.Settle(r.key),false,r.won?Cue.Win:Cue.Defeat))return;
                    if(Game.army!=null)
                    {
                        CenterTown(Game.army.To);Go(Game.pending!=null?Page.Report:Game.continuing?Page.Continue:Page.Dispatch);
                    }
                    else {CenterTown(r.focus);Go(string.IsNullOrEmpty(Game.outcome)?Page.Debrief:Page.City);}
                    Notify(r.headline+" · 已结算");
                });
            }
        }
    }
}
