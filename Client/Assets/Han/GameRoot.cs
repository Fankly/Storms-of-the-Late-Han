using System;
using System.Collections;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using static Han.Client.Palette;
using static Han.Client.Desktop;

namespace Han.Client
{
    enum Page { City, Civic, Target, March, Ledger, Officers, Log, Intel, Orders, CombatLog, Options, Keys, Help, Dispatch, Report, Debrief, Continue }

    public sealed partial class GameRoot : MonoBehaviour
    {
        public Desktop UI { get; private set; }
        public Diorama Stage { get; private set; }
        public Session Session { get; private set; }
        public Preferences Settings { get; private set; }
        public Campaign Game => preview ?? Session.Game;
        public bool Opening => preview != null;
        public bool Fighting { get; private set; }
        public bool Loading { get; private set; }
        public int SelectedUnit => selectedUnit;
        public Rect MapArea {get;private set;}
        public string Slot => Path.Combine(directory,"manual.json");
        string ConfigFile => Path.Combine(directory,"controls.json");
        string directory;
        Campaign preview;
        Cues audioCues;
        Page page, returnPage;
        string requestedFocus, defaultFocus, returnFocus, status, help, battleSummary;
        float statusUntil;
        bool redraw, keyboardMode, pausedEnemy;
        Rect panel, body, footer, tipArea;
        int era, owner, selectedUnit, cursor=-1, binding=-1;
        Dialog dialog;
        TextAnchor left => TextAnchor.MiddleLeft;
        TextAnchor right => TextAnchor.MiddleRight;
        City Selected => Game.City(Game.view.selected);
        Battle War => Game.battle;
        float W => UI.W;
        float H => UI.H;
        float X => body.x;
        float B => body.width;
        float Y => body.y;
        float Floor => footer.y;
        float MapWidth => UI.Edge;
        bool Auxiliary => page==Page.Keys || page==Page.Options || page==Page.Help || page==Page.CombatLog;
        bool Modal => dialog!=null;
        string KeyName(Binding b) => Settings.KeyName(b);
        string ConfirmName => KeyName(Binding.Confirm);
        string CancelName => KeyName(Binding.Cancel);

        public void StartAt(string saveDirectory)
        {
            DontDestroyOnLoad(gameObject);
            QualitySettings.vSyncCount=1; Application.targetFrameRate=60;
            directory=saveDirectory;
            Settings=Preferences.Read(ConfigFile);
            Session=new Session(Path.Combine(directory,"campaign.json"));
            audioCues=new Cues(gameObject){muted=Settings.muted};
            UI=new Desktop(transform);
            if (Session.Exists)
            {
                try { Session.Load(); }
                catch(Exception e) { Notify("自动存档读取失败，旧文件已保留。"+e.Message,true); }
            }
            if(Session.Game==null) PreviewEra(0);
            else RestoreView();
            Stage=new Diorama(false,Game);
            Refresh();
        }
        void OnDestroy()
        {
            Stage?.Dispose(); audioCues?.Dispose();
        }
        void OnApplicationQuit() => PersistView();
        void PersistView()
        {
            if(Session?.Game==null) return;
            try { Session.SaveAs(); }
            catch(Exception e) { Notify("未能保存镜头。"+e.Message,true); }
        }
        void CommitSettings()
        {
            try { Settings.Write(ConfigFile);audioCues.muted=Settings.muted; }
            catch(Exception e) { Notify("设置写入失败。"+e.Message,true); }
            redraw=true;
        }
        void Notify(string text,bool error=false)
        {
            status=text;statusUntil=Time.unscaledTime+(error?6f:2.7f);
            if(error) audioCues?.Play(Cue.Error);
            redraw=true;
        }
        void FocusOn(string id)
        {
            requestedFocus=id;redraw=true;
        }
        void Go(Page next,string focus=null,bool top=true)
        {
            if(top && UI!=null) UI.ScrollTo(0);
            page=next;binding=-1;requestedFocus=focus;redraw=true;
        }
        void Utility(Page next)
        {
            if(!Auxiliary) { returnPage=page;returnFocus=UI.Focus?.id; }
            Go(next);
        }
        void Back()
        {
            if(binding>=0) {binding=-1;redraw=true;return;}
            if(Modal){CloseDialog();return;}
            if(Auxiliary)
            {
                if(page==Page.Keys) Go(Page.Options,"keys");
                else Go(returnPage,returnFocus);
                return;
            }
            if(Opening)
            {
                if(Session.Game!=null) { preview=null;RestoreView(); }
                else Utility(Page.Options);
                return;
            }
            if(Fighting)
            {
                if(cursor>=0) ClearAim();
                else LeaveBattle();
                return;
            }
            if(page==Page.March) {Go(Page.Target,"target."+destination);return;}
            if(page!=Page.City) {Go(Page.City,page==Page.Civic?"govern":page==Page.Target?"military":"");return;}
            Utility(Page.Options);
        }
        bool Change(Action<Campaign> order,bool reversible=false,Cue cue=Cue.Order)
        {
            try
            {
                Session.Apply(order,reversible);audioCues.Play(cue);redraw=true;return true;
            }
            catch(Exception ex)
            {
                pausedEnemy=true;Notify("未提交 · "+ex.Message,true);return false;
            }
        }
        void Undo()
        {
            if(!Session.CanUndo||Opening||(!Fighting && !Game.Free)) {Notify("交接回合、出征、结算和结月后不能回退",true);return;}
            try
            {
                Session.Undo();motion=null;audioCues.Play(Cue.Cancel);
                if(Fighting) ChooseAvailable();
                else Go(Page.City);
                Notify("已回退一条命令");
            }
            catch(Exception ex) {Notify("无法回退。"+ex.Message,true);}
        }
        void RestoreView()
        {
            var g=Game;
            era=g.era; owner=g.player;
            if(g.army!=null)
            {
                g.view.selected=g.army.To;
                if(g.battle!=null){g.view.east=g.battle.east;g.view.north=g.battle.north;g.view.zoom=Mathf.Max(1.55f,g.view.zoom);}
                else CenterTown(g.army.To);
            }
            Go(Page.City,g.Free?g.view.focus:"pending");
        }
        void ManualSave()
        {
            if(Opening) {Notify("先确认年代和势力，建立新局",true);return;}
            try { Session.SaveAs(Slot);audioCues.Play(Cue.Order);Notify("已手动保存 · "+Game.Date); }
            catch(Exception ex){Notify("手动保存失败。"+ex.Message,true);}
        }
        void LoadManual()
        {
            if(!File.Exists(Slot)){Notify("还没有手动存档",true);return;}
            Ask("读取手动存档","将用手动保存的进度替换当前自动进度。未完的交战可从天下地图返回。","确认读取",()=>
            {
                try
                {
                    Session.Load(Slot);preview=null;RestoreView();
                    if(Fighting)Switch(false);
                    Notify("已读取 · "+Game.Date);
                }
                catch(Exception e){Notify("读档失败，保留当前进度。"+e.Message,true);}
            });
        }
        void Switch(bool fight)
        {
            if(Loading || fight==Fighting)return;
            pointerHeld=dragging=false;pressed=null;
            Loading=true;StartCoroutine(Transition(fight));
        }
        IEnumerator Transition(bool fight)
        {
            UI.Begin();UI.Fill(At(0,0,W,H),Dark);
            UI.CenterText(At(0,H*.5f-47,W,56),fight?"调兵布阵":"返回天下",32,Bright,Face.Serif);
            UI.CenterText(At(0,H*.5f+19,W,34),fight ? War.place+" · 正在展开战场" : "正在恢复城池与军情",16,Rice);
            UI.End(null,null,false);
            yield return null;
            motion=null; Stage.Dispose(); Stage=null;
            var load=SceneManager.LoadSceneAsync(fight ? "Battlefield":"World",LoadSceneMode.Single);
            yield return load;
            Fighting=fight;Stage=new Diorama(Fighting,Game);Loading=false;
            if(Fighting)
            {
                cursor=-1; pausedEnemy=false;enemyAt=Time.unscaledTime+.63f;
                Go(Page.Orders); ChooseAvailable();audioCues.Play(Cue.Start);
            }
            Refresh();
        }
        void LeaveBattle()
        {
            Go(Game.pending!=null?Page.Report:Page.City,Game.pending!=null ? "acceptReport":"pending");Switch(false);
        }
        void Update()
        {
            if(Loading||UI==null)return;
            if(status!=null&&Time.unscaledTime>=statusUntil){status=null;redraw=true;}
            if(UI.Resized)redraw=true;
            if(redraw)Refresh();
            HandleInput();
            if(Loading)return;
            if(Fighting)AdvanceCombat();
            if(Loading)return;
            if(redraw)Refresh();
            UpdateFeedback();
        }
        void Refresh()
        {
            if(Loading)return;
            string focus=requestedFocus??UI.Focus?.id;
            redraw=false;requestedFocus=null;defaultFocus=null;help=null;battleSummary=null;
            UI.Begin();
            float top=Opening?UI.Margin:78;
            panel=At(UI.Edge,top,UI.Side,H-top-UI.Margin);
            MapArea=Fighting?At(12,91,MapWidth-26,H-157):Opening ? At(21,64,MapWidth-34,H-181) : At(16,83,MapWidth-30,H-162);
            Stage.Frame(MapArea,UI.Scale,Game.view);
            if(Fighting)
            {
                Stage.SyncCombat(War,selectedUnit);
                CombatMap();
            }
            else
            {
                Stage.SyncWorld(Game,page==Page.March?PathChosen:null);
                WorldMap();
            }
            if(Auxiliary)ToolsPanel();
            else if(Opening)OpeningPanel();
            else if(Fighting)OrdersPanel();
            else WorldPanel();
            if(!Opening && !Fighting && !Auxiliary) WorldToolbar();
            else if(Opening) EraToolbar();
            else if(Fighting) BattleToolbar();
            if(Modal)DialogPanel();
            UI.End(focus,defaultFocus,keyboardMode);
            if(!Opening && !Fighting && !Modal && page==Page.City && UI.Focus!=null)
                Game.view.focus=UI.Focus.id;
            DrawFeedback();
        }
    }
}
