using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using static Han.Client.Desktop;
using static Han.Client.Palette;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        sealed class Motion
        {
            public int actor,target=-1,loss,counter;
            public float started,seconds;
            public MoveKind kind;
            public Vector3[] steps;
        }
        Motion motion;
        float enemyAt;
        int pointed=-1;
        bool showDanger=true;
        Unit Active => War!=null && selectedUnit>=0 && selectedUnit<War.units.Count?War.units[selectedUnit]:null;
        IEnumerable<Unit> Mine => War.units.Where(u=>u.attack==War.humanAttacks);
        void ChooseAvailable()
        {
            var t=Mine.FirstOrDefault(u=>!u.done&&u.count>0)??Mine.FirstOrDefault(u=>u.count>0);
            selectedUnit=t?.index??-1;cursor=-1;pointed=-1;redraw=true;
            if(War.HumanTurn)FocusOn(t==null||t.done?"endturn":"squad."+selectedUnit);
        }
        void ClearAim()
        {
            cursor=pointed=-1;
            FocusOn("squad."+selectedUnit);
        }
        void PickUnit(int index)
        {
            if(index<0 || index>=War.units.Count || War.units[index].attack!=War.humanAttacks || War.units[index].count==0)return;
            selectedUnit=index;cursor=-1;pointed=-1;
            FocusOn("squad."+index);
        }
        void NextUnit()
        {
            var troops=Mine.Where(u=>u.count>0&&!u.done).ToArray();
            if(troops.Length==0)troops=Mine.Where(u=>u.count>0).ToArray();
            if(troops.Length==0)return;
            int i=Array.FindIndex(troops,u=>u.index==selectedUnit);
            PickUnit(troops[(i+1)%troops.Length].index);
        }
        void TileClick(int p)
        {
            if(!War.HumanTurn || p<0 || motion!=null || Auxiliary || Modal)return;
            var u=War.At(p);
            if(u!=null && u.attack==War.humanAttacks){PickUnit(u.index);return;}
            if(cursor==p && Active!=null)
            {
                Act(u==null?MoveKind.Move:MoveKind.Strike,p);return;
            }
            cursor=p;FocusOn("command");
        }
        string CellInfo(int p)
        {
            if(p<0 || Active==null)return "";
            var u=War.At(p);
            if(u!=null) return (u.attack==War.humanAttacks?"我军":"敌军")+" · "+u.Label+" "+u.count+" 兵  /  "+u.State;
            int cost=War.Cost(Active.type,p);
            string msg=Battle.Names[(int)War.tiles[p]]+" · "+(cost==0?"不能通行":"入格 "+cost+" 点");
            if(cost>0 && War.Threatened(Active,p))msg+=" · 在敌军射界内";
            return msg;
        }
        Motion PlanMotion(int index,MoveKind kind,int pos)
        {
            var u=War.units[index];var q=War.Preview(u,kind,pos);
            if(!q.Allowed)return null;
            if(kind!=MoveKind.Move && kind!=MoveKind.Strike)return null;
            int target=kind==MoveKind.Strike?War.At(pos).index:-1;
            var steps=(q.steps??new List<int>{u.pos,pos}).Select(Stage.Cell).ToArray();
            return new Motion { actor=index,target=target,kind=kind,started=Time.unscaledTime,steps=steps,
                seconds=kind==MoveKind.Move?.115f+.054f*(steps.Length-1):.385f,loss=q.hit,counter=q.counter };
        }
        void Act(MoveKind kind,int p=-1)
        {
            if(motion!=null||!War.HumanTurn||Active==null)return;
            var q=War.Preview(Active,kind,p);
            if(!q.Allowed){Notify(q.error,true);return;}
            var animation=PlanMotion(selectedUnit,kind,p);
            if(!Change(g=>g.Play(selectedUnit,kind,p),true,kind==MoveKind.Move?Cue.Move:kind==MoveKind.Strike?Cue.Strike:Cue.Order))return;
            cursor=pointed=-1;motion=animation;
            if(War.finished){enemyAt=Time.unscaledTime+.51f;return;}
            if(Active.done)
            {
                var ready=Mine.FirstOrDefault(u=>!u.done&&u.count>0);
                if(ready!=null) PickUnit(ready.index);
                else FocusOn("endturn");
            }
            else FocusOn("squad."+selectedUnit);
        }
        void FinishTurn()
        {
            if(!War.HumanTurn || motion!=null)return;
            int remaining=Mine.Count(u=>!u.done&&u.count>0);
            void Submit()
            {
                if(!Change(c=>c.EndTurn(),false,Cue.Next))return;
                cursor=pointed=-1;enemyAt=Time.unscaledTime+(Settings.quick?.1f:.49f); pausedEnemy=false;
            }
            if(remaining>0)Ask("结束我方回合","还有 "+remaining+" 队未行动。交由敌方行动后，本回合的命令不能再回退。","结束回合",Submit);
            else Submit();
        }
        void Retreat()
        {
            if(!War.HumanTurn||motion!=null)return;
            bool attacks=War.humanAttacks;int n=Game.RetreatTo(attacks);
            if(n==0){Notify("无相邻己城，退路受阻。可以继续守城。",true);return;}
            int loss=Mine.Sum(u=>u.initial-u.count);
            string text=string.Join("、",Mine.Where(u=>u.count>0).Select(u=>u.Label+u.count))+" 将撤至"+Atlas.Name(n)+"。\n已损失 "+loss+" 兵，已耗粮 "+(attacks?Game.army.grain:0)+"。";
            if(!attacks)text+="\n"+War.place+" 将归于"+Game.Faction(Game.army.owner)+"。";
            void Submit(){if(Change(g=>g.Withdraw(),false,Cue.Defeat))LeaveBattle();}
            Ask(attacks?"撤回部队":"放弃守城",text,attacks?"确认撤军":"继续弃城",()=>
            {
                if(attacks)Submit();else Ask("确认弃城",War.place+" 将易主，余部移驻"+Atlas.Name(n)+"。","弃城撤军",Submit);
            });
        }
        void AdvanceCombat()
        {
            if(motion!=null)
            {
                var a=motion;float time=Mathf.Clamp01((Time.unscaledTime-a.started)/a.seconds);
                Vector3 start=a.steps[0],end=a.steps.Last();
                if(a.kind==MoveKind.Move)
                {
                    float k=time*(a.steps.Length-1);int i=Mathf.Min(Mathf.FloorToInt(k),a.steps.Length-2);
                    Vector3 point=Vector3.Lerp(a.steps[i],a.steps[i+1],k-i)+Vector3.up*(.064f*Mathf.Sin((k-i)*Mathf.PI));
                    Stage.Animate(a.actor,point,a.steps[i+1]-a.steps[i]);
                }
                else
                {
                    // Short recoil and a hold at contact. The simulation has already been saved.
                    Vector3 d=(end-start).normalized;
                    float thrust=time<.22f?Mathf.SmoothStep(-.064f,.26f,time/.22f):time<.37f?.26f:Mathf.SmoothStep(.26f,0,(time-.37f)/.63f);
                    Stage.Animate(a.actor,start+d*thrust,d);
                    if(time>.2f) Stage.Animate(a.target,end+d*(.153f*Mathf.Exp(-(time-.2f)*4.7f)*Mathf.Sin((time-.2f)*26)),-d);
                }
                if(time>=1){motion=null;Stage.SyncCombat(War,selectedUnit);redraw=true;}
                return;
            }
            if(Modal||Auxiliary||Time.unscaledTime<enemyAt)return;
            if(War.finished){LeaveBattle();return;}
            if(War.HumanTurn || pausedEnemy)return;
            Order order=Opponent.Choose(War);
            var next=order.unit<0||Settings.quick?null:PlanMotion(order.unit,order.kind,order.pos);
            if(!Change(g=>g.EnemyStep(),false,order.unit<0?Cue.Next:order.kind==MoveKind.Strike?Cue.Strike:Cue.Move))return;
            motion=next;
            enemyAt=Time.unscaledTime+(Settings.quick?.045f:order.kind==MoveKind.Strike?.63f:.455f);
            if(War.HumanTurn){ChooseAvailable();Notify("我军行动 · 第 "+War.round+" 轮");}
        }

        Rect CellRect(int p,float scale=1)
        {
            float size=scale/Stage.WorldPerPoint;
            return Center(Stage.Project(Stage.Cell(p)),size,size*Stage.Slope);
        }
        void CombatMap()
        {
            var b=War;
            UI.Grad(At(0,0,MapWidth,106),Fade(Deep,.62f),Fade(Deep,0));
            UI.Grad(At(0,H-126,MapWidth,126),Fade(Deep,0),Fade(Deep,.82f));
            UI.Night(At(-2,-2,W+4,69));
            UI.Say(At(24,2,201,59),b.place+" · "+(b.field?"野战":b.humanAttacks?"攻城":"守城"),23,Snow,left,Face.Serif);
            UI.Say(At(235,3,168,57),"第 "+b.round+" / "+b.limit+" 轮",19,Bright,left,Face.Serif);
            UI.Say(At(389,3,189,57),(b.field?"通道":"内城")+"占据  "+b.held+" / "+b.rules.hold,17,Rice);
            string acting=b.finished?"战斗结束":b.HumanTurn?"我军行动":"敌军行动";
            if(W>954)UI.Say(At(570,3,148,57),acting,18,b.HumanTurn?Mint:Hex(0xFFB58A),left,Face.Serif);
            UI.Button("leave",At(W-277,13,139,38),"返回天下",LeaveBattle,Tone.Night,Mark.Home,"暂离战场，保留本轮进度");
            UI.Button("warlog",At(W-132,13,69,38),"战录",()=>Utility(Page.CombatLog),Tone.Night);
            UI.Button("options",At(W-56,13,37,38),"",()=>Utility(Page.Options),Tone.Night,Mark.Gear,"设置与存档");
            UI.Shape(At(24,110,44,44),Mark.North,Bright,1.4f);
            UI.CenterText(At(25,86,41,23),"北",15,Snow,Face.Serif);
            var u=Active;
            var paths=u!=null && !u.done && !u.moved && b.HumanTurn ? b.Paths(u) : null;
            int aim=cursor>=0?cursor:pointed;
            int stride=u==null?0:b.rules.Move(u.type);
            for(int p=0;p<Battle.Cells;p++)
            {
                var r=CellRect(p,.96f);
                if(paths!=null && paths.cost[p]<=stride && p!=u.pos)
                {
                    UI.Fill(r,Fade(Hex(0x23FAE5),.275f));UI.Stroke(r,Fade(Hex(0xCEFFF3),.894f),1.15f);
                }
                if(u!=null && b.HumanTurn && showDanger && b.Cost(u.type,p)>0 && b.Threatened(u,p))
                {
                    UI.Line(r.x+1,r.yMax-3,r.width-2,Hex(0xDC492C),2.55f);
                    UI.Shape(At(r.xMax-10,r.y+3,7,7),Mark.Diamond,Hex(0xB32518));
                }
            }
            if(paths!=null && aim>=0 && paths.cost[aim]<=stride)
            {
                var steps=paths.Path(aim);
                for(int i=1;i<steps.Count;i++)
                {
                    Vector2 a=CellRect(steps[i-1]).center,z=CellRect(steps[i]).center;
                    UI.Shape(Center((a+z)*.5f,20,20),Mark.Chevron,Deep,4,Mathf.Atan2(a.y-z.y,z.x-a.x)*Mathf.Rad2Deg);
                    UI.Shape(Center((a+z)*.5f,20,20),Mark.Chevron,Bright,2,Mathf.Atan2(a.y-z.y,z.x-a.x)*Mathf.Rad2Deg);
                }
            }
            var objective=CellRect(b.objective,.95f);
            UI.Shape(objective,Mark.Corner,Hex(0xFFE289),2.6f);
            if(b.At(b.objective)==null)
            {
                var spot=Center(objective.center,41,22);UI.Fill(spot,Fade(Red,.93f));
                UI.CenterText(spot,b.field?"通道":"内城",14,Snow,Face.Serif);
            }
            if(aim>=0)UI.Shape(CellRect(aim),Mark.Corner,cursor>=0?Snow:Bright,2.4f);
            foreach(var soldier in b.units.Where(e=>e.count>0))
            {
                bool ours=soldier.attack==b.humanAttacks;
                bool active=soldier==u;
                var r=CellRect(soldier.pos);var badge=Center(new Vector2(r.center.x,r.yMax-3),Mathf.Max(47,r.width*.91f),19);
                if(active)UI.Shape(Pad(r,1,1),Mark.Corner,Bright,2.4f);
                var pigment=ours?Allied:Enemy;
                UI.Fill(badge,soldier.done?Color.Lerp(Dark,pigment,.53f):pigment);
                UI.Stroke(badge,active?Bright:Fade(Snow,.84f));
                UI.CenterText(badge,(soldier.guard?"守":soldier.Label.Substring(0,1))+" "+soldier.count,12,Snow);
                if(ours && soldier.done)UI.Shape(At(badge.xMax-6,badge.y-7,12,12),Mark.Check,Bright,2.4f);
                // The entire body and count belong to this tile. Never take the next
                // row's centre, even when the neighbour stands on a hill.
                if(!Auxiliary)
                {
                    var hit=Rect.MinMaxRect(r.xMin,r.yMin,r.xMax,badge.yMax);
                    UI.Register("man."+soldier.index,hit,(ours?"我军":"敌军")+soldier.Label,
                        ()=>TileClick(soldier.pos),CellInfo(soldier.pos),true);
                }
            }
            if(motion?.kind==MoveKind.Strike)
            {
                void Impact(Vector3 pos,int loss)
                {
                    if(loss<=0)return;
                    var pt=Stage.Project(pos+Vector3.up*.61f);
                    UI.Shape(Center(pt,24,24),Mark.Battle,Bright,2.8f);
                    var popup=Center(pt+Vector2.down*24,64,27);UI.Fill(popup,Fade(Deep,.89f));
                    UI.CenterText(popup,"−"+loss,19,Hex(0xFFB884),Face.Serif);
                }
                Impact(motion.steps.Last(),motion.loss);Impact(motion.steps[0],motion.counter);
            }
        }
        void BattleToolbar()
        {
            if(Auxiliary)return;
            float y=H-55;
            UI.Button("danger",At(19,y,121,36),showDanger?"隐藏射界":"显示射界",()=>{showDanger=!showDanger;redraw=true;},Tone.Night,Mark.Target,"红线标出敌军当前可攻击的格子",14);
            UI.Button("speed",At(148,y,103,36),Settings.quick?"敌军加速":"正常速度",()=>{Settings.quick=!Settings.quick;CommitSettings();},Tone.Night,help:"切换敌军行动速度",size:14);
            // One region alternates between the latest order and contextual help.
            // Never leave a log line visible under a shorter tooltip.
            var log=War.log.FirstOrDefault()??"";
            if(Measure(log,14)<=MapWidth-466)battleSummary=log;
            if(War.HumanTurn)
            {
                UI.Button("undo",At(MapWidth-189,y,88,36),"回退",Undo,Tone.Night,Mark.Replay,"回退上一步 · "+KeyName(Binding.Undo));
                UI.Button("retreat",At(MapWidth-94,y,75,36),"撤退",Retreat,Tone.Night,help:"查看战损与可撤方向");
            }
        }
        void OrdersPanel()
        {
            var b=War;var u=Active;bool human=b.HumanTurn;
            int target=cursor>=0?cursor:pointed;
            bool aiming=human && u!=null && target>=0 && b.At(target)!=u;
            Frame(b.finished?"胜负已定":human ? "我军指挥":"敌军行动",(b.humanAttacks?"击溃守军或占领":"守住")+(b.field?"通道":"内城")+"  ·  余 "+(b.limit-b.round+1)+" 轮",aiming?3:2,false);
            float y=Heading("我军部队",Y,"兵力 "+b.Strength(b.humanAttacks));
            int num=0;
            foreach(var team in Mine)
            {
                int k=team.index;num++;var rect=Full(y,39);bool on=team==u;
                UI.Fill(rect,on?Jade:Fade(Snow,.52f));UI.Stroke(rect,Fade(Gold,.62f));
                UI.CenterText(At(X+6,y+6,27,27),num.ToString(),16,on?Bright:Red,Face.Serif);
                UI.Say(At(X+42,y,65,39),team.Label,16,on?Snow:Ink,left,Face.Serif);
                UI.Say(At(X+B*.42f,y,B*.27f,39),team.count.ToString(),17,on?Snow:Ink);
                UI.Say(Pad(rect,11,0),team.State,14,on?Bright:Quiet,right);
                UI.Register("squad."+k,rect,team.officer+" · "+team.Label,()=>PickUnit(k),team.count==0?"该队已溃散":team.officer+" · 移动力 "+b.rules.Move(team.type));y+=44;
            }
            if(u!=null)
            {
                y=Heading(u.officer+" · "+u.Label,y+5,"移动力 "+b.rules.Move(u.type));
                string hint=u.type==Arm.Bow?"射程 2 至 "+b.rules.range+" 格，贴身时无法射击。":u.type==Arm.Foot?"克制骑兵。固守可抵消下次受击的 "+b.rules.guard+"%。":"善突袭弓手，浅滩与林地行动较慢。";
                y=Paragraph(hint,y,Quiet,14);
            }
            string previewText=null;
            string reason=null;MoveKind kind=MoveKind.Move;
            if(human && u!=null)
            {
                if(aiming)
                {
                    kind=b.At(target)!=null?MoveKind.Strike:MoveKind.Move;
                    var q=b.Preview(u,kind,target);
                    if(q.Allowed)previewText=kind==MoveKind.Move?"移动消耗 "+q.cost+" 点  ·  途经 "+(q.steps.Count-1)+" 格":"敌损 "+q.hit+" 兵   ·   反击我损 "+q.counter+" 兵";
                    else reason=q.error;
                }
                else y=Paragraph(u.done?"此队已行动，请切换部队或结束回合。":"点青色格或敌军预览，再点一次确认。红线标出敌方射界。",y,Quiet,14);
            }
            else y=Paragraph(b.log.FirstOrDefault()??"正在交接行动",y,Red);
            int retreat=Game.RetreatTo(b.humanAttacks);
            y=Pair("退路",retreat>0?Atlas.Name(retreat):"无相邻己城",y);
            y=Pair("来路",Game.army.Last.Approach(Game.army.From)+" · "+Game.army.Last.feature,y,null,14);
            Finish(y);
            if(aiming)
            {
                bool risk=kind==MoveKind.Move && b.Threatened(u,target);
                UI.CenterText(Full(Floor-3,24),CellInfo(target),14,risk?Red:Ink);
                UI.CenterText(Full(Floor+20,25),reason??previewText,14,reason==null?Jade:Red);
                footer.y+=47;
            }
            if(b.finished){Primary("result","查看战报",LeaveBattle,y:Floor+44);return;}
            if(!human)
            {
                UI.CenterText(Full(Floor,33),"敌军 "+b.Strength(!b.humanAttacks)+" 兵",15,Red);
                Primary("fast",pausedEnemy?"重试敌军行动":Settings.quick?"恢复常速":"加快敌军行动",()=>
                {
                    if(pausedEnemy){pausedEnemy=false;redraw=true;}else{Settings.quick=!Settings.quick;CommitSettings();}
                },y:Floor+44);return;
            }
            if(cursor>=0 && b.At(cursor)!=u)
            {
                var k=kind;
                UI.Button("clear",Col(Floor,0,2),"取消预览",ClearAim);
                UI.Button("command",Col(Floor,1,2),k==MoveKind.Strike?"确认攻击":"确认移动",()=>Act(k,cursor),reason==null?Tone.Active:Tone.Disabled,help:reason??"提交本次命令");
            }
            else
            {
                UI.Button("guard",Col(Floor,0,2),"固守",()=>Act(MoveKind.Guard),u?.type==Arm.Foot && !u.done?Tone.Active:Tone.Disabled,Mark.Shield,"步兵减轻一次受击");
                UI.Button("wait",Col(Floor,1,2),"待命",()=>Act(MoveKind.Wait),u?.done==false?Tone.Paper:Tone.Disabled,help:"结束此队行动");
            }
            Primary("endturn","结束回合",FinishTurn,"交由敌军行动 · "+KeyName(Binding.End),y:Floor+46);
            if(Mine.Any(x=>!x.done&&x.count>0))defaultFocus=cursor>=0 && b.At(cursor)!=u?"command":"squad."+selectedUnit;
        }
    }
}
