#if DEVELOPMENT_BUILD || UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace Han.Client
{
    // Runs only with -hanReview. Events follow the same hit testing, focus and command
    // path as player input. A GUID can share a test checkpoint across two processes.
    sealed class ReviewDriver : MonoBehaviour
    {
        GameRoot root;
        string output;
        float deadline;
        bool exiting;
        Desktop UI => root.UI;
        Campaign Game => root.Game;
        Battle War => Game.battle;
        static string Argument(string flag)
        {
            var args=Environment.GetCommandLineArgs();
            int i=Array.IndexOf(args,flag);
            return i>=0 && i+1<args.Length ? args[i+1] : null;
        }
        public static string SaveDirectory()
        {
            if(!Guid.TryParseExact(Argument("-hanResume")??Argument("-hanCheckpoint"),"N",out var id))
                id=Guid.NewGuid();
            return Path.Combine(Application.temporaryCachePath,"HanReview",id.ToString("N"));
        }
        static void Check(bool ok,string reason)
        {
            if(!ok)throw new InvalidOperationException("Han review failed: "+reason);
        }
        void OnLog(string message,string stack,LogType type)
        {
            if(exiting || type!=LogType.Error && type!=LogType.Assert && type!=LogType.Exception)return;
            exiting=true;Application.Quit(2);
        }
        void Update()
        {
            if(!exiting && deadline>0 && Time.realtimeSinceStartup>deadline)
                Debug.LogError("Han review timed out");
        }
        void OnDestroy()
        {
            Application.logMessageReceived-=OnLog;
            if(root==null)return;
            if(root.ReviewMouse?.added==true)InputSystem.RemoveDevice(root.ReviewMouse);
            if(root.ReviewKeyboard?.added==true)InputSystem.RemoveDevice(root.ReviewKeyboard);
        }
        IEnumerator Start()
        {
            Application.logMessageReceived+=OnLog;
            Application.runInBackground=true;
            deadline=Time.realtimeSinceStartup+90;
            root=GetComponent<GameRoot>();
            root.ReviewMouse=InputSystem.AddDevice<Mouse>();
            root.ReviewKeyboard=InputSystem.AddDevice<Keyboard>();
            output=Argument("-hanReview")??Path.Combine(Path.GetTempPath(),"HanReview");
            Directory.CreateDirectory(output);
            yield return new WaitForSecondsRealtime(.5f);
            if(Argument("-hanResume")!=null)
            {
                Check(!root.Opening && !root.Fighting && War!=null && !War.HumanTurn,"restart must show world during enemy turn");
                string snapshot=File.ReadAllText(Path.Combine(output,"enemy.json"));
                Check(JsonUtility.ToJson(War)==snapshot,"restart changed enemy orders, units or terrain");
                yield return Capture("restart");
                yield return Click("pending");
                Check(!War.HumanTurn && root.Fighting,"resume enemy");
            }
            else
            {
                yield return OpeningAndMarch();
                if(Argument("-hanScenario")=="victory")
                {
                    yield return VictoryAndTransfer();
                    Debug.Log("Han review complete · victory · "+Screen.width+"x"+Screen.height);
                    exiting=true;Application.Quit(0);yield break;
                }
                yield return OrdersAndReload();
                if(Argument("-hanCheckpoint")!=null)
                {
                    // Exit between two completed enemy orders, including during animation.
                    string last=War.log[0];
                    while(!War.HumanTurn && War.log[0]==last)yield return null;
                    Check(!War.HumanTurn && !War.finished,"enemy order boundary");
                    File.WriteAllText(Path.Combine(output,"enemy.json"),JsonUtility.ToJson(War));
                    Debug.Log("Han checkpoint ready after "+War.log[0]);
                    exiting=true;Application.Quit(0);yield break;
                }
            }
            while(!War.HumanTurn)yield return null;
            Check(War.round==2 && !root.Session.CanUndo,"enemy must advance exactly once");
            yield return Capture("roundTwo");
            yield return Click("retreat");yield return Click("yes");yield return Capture("report");
            Check(!root.Fighting && Game.pending!=null && !Game.Free,"unsettled report");
            int survivors=Game.pending.left;
            yield return Click("back");
            yield return Click("pending");yield return Click("acceptReport");yield return Capture("debrief");
            Check(Game.Free && Game.settled.Count==1 && Game.City(1).troops==2200+survivors && Game.City(1).grain==3600,"retreat accounting");
            yield return Click("journal");yield return Click("last");
            Check(UI.Find("acceptReport")==null && Game.settled.Count==1,"read-only report");
            yield return Click("seeCity");yield return Click("end");yield return Click("yes");
            Check(Game.month==2 && Game.orders==3,"month transition");
            Debug.Log("Han review complete · "+Screen.width+"x"+Screen.height+" · "+Game.settled.Count+" receipt · "+Game.Date);
            exiting=true;Application.Quit(0);
        }

        // Supply orders only in this explicitly requested development scenario.
        // Rules generate the test's choices, but every action goes through player input.
        IEnumerator VictoryAndTransfer()
        {
            yield return Click("speed");
            int orders=0, strikes=0;
            while(Game.pending==null)
            {
                if(!War.HumanTurn){yield return null;continue;}
                Check(++orders<=100,"combat order limit");
                var order=Opponent.Choose(War);
                if(order.unit<0)
                {
                    yield return Click("endturn");
                    Check(UI.Find("yes")==null,"missed an uncommitted squad");
                    continue;
                }
                var actor=War.units[order.unit];
                if(root.SelectedUnit!=actor.index)yield return Click("squad."+actor.index);
                if(order.kind==MoveKind.Move || order.kind==MoveKind.Strike)
                {
                    var target=War.At(order.pos);
                    var preview=War.Preview(actor,order.kind,order.pos);
                    Check(preview.Allowed,"illegal scripted order");
                    var pt=root.Stage.Project(root.Stage.Cell(order.pos));
                    yield return Tap(pt);
                    Check(UI.Find("command")!=null && UI.Focus.id=="command","command focus "+order.kind);
                    if(target!=null && strikes++==0)yield return Capture("strike");
                    yield return Tap(pt);
                    var updated=War.units[actor.index];
                    if(target==null)Check(updated.pos==order.pos && updated.moved,"movement did not reach destination");
                    else Check(War.units[target.index].count==target.count-preview.hit &&
                        updated.count==actor.count-preview.counter,"damage differs from preview");
                    yield return new WaitForSecondsRealtime(.45f);
                }
                else yield return Click(order.kind==MoveKind.Guard?"guard":"wait");
            }
            while(root.Loading || root.Fighting)yield return null;
            Check(Game.pending.won && Game.City(3).owner!=Game.player && strikes>0,"victory must await confirmation");
            var report=Game.pending;
            yield return Capture("victory");
            yield return Press(Key.F5);
            yield return Click("acceptReport");
            Check(Game.settled.SequenceEqual(new[]{report.key}) && Game.City(3).owner==Game.player &&
                Game.City(3).troops==report.left && Game.Here(3).Any(o=>o.name=="刘备" && o.used),"new garrison");
            yield return Press(Key.F9);yield return Click("yes");
            Check(Game.pending?.key==report.key && Game.settled.Count==0 && UI.Find("pending")!=null,"unsettled reload");
            yield return Click("pending");yield return Click("acceptReport");
            Check(Game.City(3).troops==report.left && Game.settled.Count==1 && Game.City(1).grain==3600,"second timeline");
            yield return Capture("captured");
            yield return Click("newroutes");
            Check(UI.Find("target.2")!=null && Game.Routes(3,2).Any(),"open frontier to Pingyuan");
            yield return Click("cancel");yield return Click("end");yield return Click("yes");
            Check(Game.month==2 && Game.Free,"next month");
            yield return Click("cities");yield return Click("locate.3");
            yield return Click("military");yield return Click("target.1");
            yield return Click("less");int before=Game.City(1).troops;
            yield return Click("send");
            Check(Game.Free && Game.orders==2 && Game.City(1).troops>before &&
                Game.City(1).troops+Game.City(3).troops==before+report.left,"transfer after capture");
            yield return Press(Key.Z);
            Check(Game.City(3).troops==report.left && Game.orders==3 && Game.settled.Count==1,"transfer undo");
            Debug.Log("Han victory verified · "+strikes+" strikes · "+report.left+" survivors · "+report.attackLoss+" lost");
        }

        IEnumerator OpeningAndMarch()
        {
            Check(root.Opening && !root.Fighting,"fresh world");
            yield return Capture("opening");
            for(int i=1;i<Atlas.Eras.Length;i++)
            {
                yield return Click("era."+i);
                Check(Game.era==i && Game.cities.Count==9,"era "+i);
            }
            yield return Click("faction.1");
            Check(Game.player==1 && Game.Capital(1)>0,"select faction");
            yield return Capture("wei");
            yield return Press(Key.RightArrow);
            Check(Game.era==0 && UI.Focus.id=="begin","keyboard era");
            yield return Press(Key.Enter);
            Check(Game.Free && !root.Opening && Game.view.selected==1,"start campaign");
            yield return Click("fit");
            foreach(var s in Atlas.Sites)
            {
                var p=root.Stage.Project(Diorama.Town(s.id));
                Check(root.Stage.HitTown(p)==s.id && UI.Find("town."+s.id)!=null,"town "+s.id);
            }
            var town=root.Stage.Project(Diorama.Town(4));
            yield return MouseEvent(town,true);yield return MouseEvent(town+Vector2.right*31,true);
            yield return MouseEvent(town+Vector2.right*31,false);
            Check(Game.view.selected==1 && Mathf.Abs(Game.view.east)>.01f,"drag must pan without selection");
            yield return Click("fit");
            yield return Tap(root.Stage.Project(Diorama.Town(4)));
            Check(Game.view.selected==4,"model selection");
            yield return Click("town.1");
            Check(Game.view.selected==1,"name selection");
            yield return Click("cities");yield return Click("locate.1");
            Check(Game.view.selected==1,"list selection");
            yield return Click("fit");yield return Capture("world");
            yield return Click("govern");yield return Capture("civic");
            yield return Click("enact");
            Check(Game.City(1).gold==1000 && Game.orders==2,"policy");
            yield return Press(Key.Z);
            Check(Game.City(1).gold==1200 && Game.orders==3,"policy undo");
            yield return Click("military");yield return Click("target.3");
            yield return Click("less");yield return Click("more");
            Check(Game.City(1).grain==4200 && Game.orders==3,"preview charged grain");
            yield return Capture("march");
            yield return Click("send");yield return Capture("briefing");
            Check(Game.army?.troops==3000 && Game.City(1).grain==3600,"single payment");
            yield return Click("fight");yield return Capture("battle");
        }

        IEnumerator OrdersAndReload()
        {
            Check(root.Fighting && War.HumanTurn,"battle transition");
            for(int i=0;i<Battle.Cells;i++)
                Check(root.Stage.HitCell(root.Stage.Project(root.Stage.Cell(i)))==i,"tile "+i);
            foreach(var u in War.units)
            {
                var projected=root.Stage.Project(root.Stage.ActorPosition(u.index));
                Check(root.Stage.HitCell(projected)==u.pos && UI.AtPoint(projected)?.id=="man."+u.index,"unit "+u.index);
            }
            var unit=War.units[root.SelectedUnit];
            int to=Battle.Around(unit.pos).First(p=>War.Preview(unit,MoveKind.Move,p).Allowed);
            var point=root.Stage.Project(root.Stage.Cell(to));
            yield return Tap(point);
            Check(UI.Focus.id=="command" && !unit.moved,"preview focus");
            yield return Capture("move");
            yield return Press(Key.Enter);
            Check(War.units[unit.index].pos==to && War.units[unit.index].moved,"move confirmation");
            yield return new WaitForSecondsRealtime(.4f);
            yield return Press(Key.Z);
            Check(War.units[unit.index].pos==unit.pos && !War.units[unit.index].moved,"move undo");
            yield return Click("guard");
            Check(War.units[0].guard && War.units[0].done,"guard order");
            yield return Press(Key.F5);
            Check(File.Exists(root.Slot),"manual save");
            yield return Click("wait");yield return Press(Key.F9);yield return Click("yes");
            Check(!root.Fighting && UI.Find("pending")!=null && UI.Find("end")==null,"load must stop on world");
            Check(War.units[0].guard && !War.units[1].done && Game.City(1).grain==3600,"manual restore");
            yield return Capture("restored");
            yield return Click("pending");
            Check(root.SelectedUnit==1 && root.Fighting,"resume available squad");
            yield return Click("leave");yield return Click("pending");
            Check(root.Fighting && War.units[0].done && Game.City(1).grain==3600,"battle roundtrip");
            yield return Click("endturn");yield return Click("yes");
            Check(!War.HumanTurn,"enemy turn");
        }
        IEnumerator Press(Key key)
        {
            InputSystem.QueueStateEvent(root.ReviewKeyboard,new KeyboardState(key));yield return null;
            InputSystem.QueueStateEvent(root.ReviewKeyboard,new KeyboardState());yield return null;
            while(root.Loading)yield return null;
        }
        IEnumerator MouseEvent(Vector2 pt,bool down,float scroll=0)
        {
            var position=new Vector2(pt.x*UI.Scale,Screen.height-pt.y*UI.Scale);
            var state=new MouseState{position=position,scroll=Vector2.up*scroll}.WithButton(MouseButton.Left,down);
            InputSystem.QueueStateEvent(root.ReviewMouse,state);yield return null;
        }
        IEnumerator Tap(Vector2 pt)
        {
            yield return MouseEvent(pt,true);yield return MouseEvent(pt,false);
            while(root.Loading)yield return null;
            yield return null;
        }
        IEnumerator Click(string id)
        {
            var c=UI.Find(id);
            Check(c!=null,"missing "+id);
            for(int i=0;c.scroll && !UI.Clip.Contains(UI.Bounds(c).center) && i<24;i++)
            {
                yield return MouseEvent(UI.Clip.center,false,UI.Bounds(c).center.y>UI.Clip.yMax?-1:1);
                c=UI.Find(id);
            }
            Vector2 point=UI.Bounds(c).center;
            Check(UI.AtPoint(point)==c,"control obscured "+id+" by "+UI.AtPoint(point)?.id);
            yield return Tap(point);
        }
        IEnumerator Capture(string name)
        {
            foreach(var c in UI.Controls)
            {
                Check(!string.IsNullOrEmpty(c.name),"unnamed control "+c.id);
                if(c.scroll || c.map)continue;
                var r=c.rect;
                Check(r.xMin>=0 && r.xMax<=UI.W+1 && r.yMin>=0 && r.yMax<=UI.H+1,"outside window "+c.id);
                Check(UI.AtPoint(r.center)==c,"overlap "+c.id);
            }
            yield return new WaitForEndOfFrame();
            var screenshot=ScreenCapture.CaptureScreenshotAsTexture();
            File.WriteAllBytes(Path.Combine(output,name+".png"),screenshot.EncodeToPNG());Destroy(screenshot);
            Debug.Log("Han captured "+name+" "+Screen.width+"x"+Screen.height);
        }
    }
}
#endif
