using System;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        Vector2 down,lastMouse;
        string pressed;
        bool dragging,pointerHeld;
        int pressedSite;
        float panEast,panNorth;
#if UNITY_EDITOR || DEVELOPMENT_BUILD
        // Isolated virtual devices for the player review and PlayMode tests.
        public Mouse ReviewMouse { get; set; }
        public Keyboard ReviewKeyboard { get; set; }
#endif

        void Activate(Control control)
        {
            if(control==null||Loading)return;
            audioCues.Play(Cue.Select);status=null;
            UI.Select(control,keyboardMode);
            control.action();
        }
        void HandleInput()
        {
            var kb=Keyboard.current;
            var m=Mouse.current;
#if UNITY_EDITOR || DEVELOPMENT_BUILD
            kb=ReviewKeyboard??kb;
            m=ReviewMouse??m;
#endif
            if(kb!=null && HandleKeys(kb))return;
            if(m==null || Loading)return;
            var raw=m.position.ReadValue();
            var mouse=new Vector2(raw.x,Screen.height-raw.y)/UI.Scale;
            bool moved=(mouse-lastMouse).sqrMagnitude>1;
            if(moved||m.leftButton.wasPressedThisFrame)
            {
                if(keyboardMode)UI.Select(UI.Focus,false);
                keyboardMode=false;lastMouse=mouse;
            }
            Control hot=UI.AtPoint(mouse);
            UI.Hover(keyboardMode?null:hot);
            bool map=!Modal && !Auxiliary && mouse.x>=0 && mouse.x<UI.Edge && mouse.y>(Opening?0:65) && mouse.y<H-(Opening?93:58);
            if(m.rightButton.wasPressedThisFrame){pointerHeld=false;Back();return;}
            float scroll=m.scroll.ReadValue().y;
            if(Mathf.Abs(scroll)>.0001f && !Modal)
            {
                float step=Mathf.Abs(scroll)>2 ? Mathf.Clamp(scroll/120,-4,4):scroll;
                if(panel.Contains(mouse))UI.ScrollTo(UI.Offset-step*52);
                else if(map && !Fighting)Zoom(Mathf.Pow(1.16f,step),mouse);
                return;
            }
            if(m.leftButton.wasPressedThisFrame)
            {
                pointerHeld=true;down=mouse;pressed=hot?.id;dragging=false;
                panEast=Game.view.east;panNorth=Game.view.north;
                pressedSite=!map || hot!=null?-1:Fighting?Stage.HitCell(mouse):Stage.HitTown(mouse);
            }
            if(pointerHeld && (m.leftButton.isPressed||m.leftButton.wasReleasedThisFrame))
            {
                if(Vector2.Distance(mouse,down)>5)dragging=true;
                if(dragging && !Modal && !Auxiliary && !Fighting && down.x<UI.Edge && (pressed==null||pressed.StartsWith("town.")))
                {
                    var delta=Stage.WorldPerPoint*(mouse-down);
                    Game.view.east=panEast-delta.x;Game.view.north=panNorth+delta.y/Stage.Slope;ClampCamera();redraw=true;
                }
                if(m.leftButton.wasReleasedThisFrame)
                {
                    pointerHeld=false;
                    if(dragging)return;
                    if(pressed!=null && pressed==hot?.id)Activate(hot);
                    else if(pressed==null && map && pressedSite>=0 && hot==null)
                    {
                        if(Fighting && pressedSite==Stage.HitCell(mouse))TileClick(pressedSite);
                        else if(!Fighting && pressedSite==Stage.HitTown(mouse))SelectTown(pressedSite);
                    }
                    return;
                }
            }
            if(Fighting && War.HumanTurn && !keyboardMode && cursor<0 && !pointerHeld)
            {
                int now=map && (hot==null || hot.id.StartsWith("man."))?Stage.HitCell(mouse):-1;
                if(now!=pointed){pointed=now;redraw=true;}
            }
        }
        bool HandleKeys(Keyboard kb)
        {
            bool Press(Binding b)=>kb[Settings.keys[(int)b]].wasPressedThisFrame;
            bool Hold(Binding b)=>kb[Settings.keys[(int)b]].isPressed;
            if(binding>=0)
            {
                var key=kb.allKeys.FirstOrDefault(k=>k.wasPressedThisFrame);
                if(key==null)return false;
                string error=Settings.Rebind((Binding)binding,key.keyCode);
                if(error!=null)Notify(error,true);
                else {CommitSettings();Notify("已改为 "+KeyName((Binding)binding));binding=-1;}
                return true;
            }
            if(kb.anyKey.wasPressedThisFrame)
            {
                if(!keyboardMode)UI.Select(UI.Focus,true);
                keyboardMode=true;UI.Hover(null);
                pointerHeld=false;
                if(pointed>=0){pointed=-1;redraw=true;}
            }
            if(Press(Binding.Cancel)){Back();return true;}
            if(kb.tabKey.wasPressedThisFrame){UI.Cycle(kb.shiftKey.isPressed?-1:1);return true;}
            if(Press(Binding.Confirm))
            {
                if(Fighting && !Auxiliary && !Modal && cursor>=0 && (UI.Focus==null || UI.Focus.id=="command" || UI.Focus.id=="squad."+selectedUnit))TileClick(cursor);
                else Activate(UI.Focus);
                return true;
            }
            if(Modal)return false;
            if(Press(Binding.Help)) {if(page==Page.Help)Back();else Utility(Page.Help);return true;}
            if(Press(Binding.Save)) {ManualSave();return true;}
            if(Press(Binding.Load)) {LoadManual();return true;}
            if(kb.pageDownKey.wasPressedThisFrame||kb.pageUpKey.wasPressedThisFrame)
            {
                UI.ScrollTo(UI.Offset+(kb.pageDownKey.wasPressedThisFrame?1:-1)*UI.Clip.height*.77f);return true;
            }
            int x=(kb.rightArrowKey.wasPressedThisFrame?1:0)-(kb.leftArrowKey.wasPressedThisFrame?1:0);
            int y=(kb.upArrowKey.wasPressedThisFrame?1:0)-(kb.downArrowKey.wasPressedThisFrame?1:0);
            if(Auxiliary){if(y!=0)UI.Cycle(-y);return y!=0;}
            if(!Opening && Press(Binding.Undo)){Undo();return true;}
            if(!Opening && Press(Binding.End)){if(Fighting)FinishTurn();else EndMonth();return true;}
            if(Fighting)
            {
                if(Press(Binding.Next)){NextUnit();return true;}
                for(int i=0;i<3;i++)
                    if(kb[(Key)((int)Key.Digit1+i)].wasPressedThisFrame)
                    {
                        var unit=Mine.ElementAtOrDefault(i);if(unit!=null)PickUnit(unit.index);return true;
                    }
                if((x!=0||y!=0)&&War.HumanTurn && Active!=null)
                {
                    int start=cursor>=0?cursor:Active.pos;
                    cursor=Battle.P(Mathf.Clamp(Battle.X(start)+x,0,10),Mathf.Clamp(Battle.Y(start)+y,0,10));
                    FocusOn(cursor==Active.pos?"squad."+selectedUnit:"command");return true;
                }
                return false;
            }
            if(Press(Binding.Home))
            {
                int n=Game.Capital(Game.player);if(n!=0){if(!Opening)Go(Page.City);SelectTown(n);CenterTown(n);}return true;
            }
            if(Press(Binding.Fit)){FitMap();return true;}
            if(Opening && x!=0){PreviewEra(era+x);return true;}
            if(Opening && (y!=0 || Press(Binding.Next)))
            {
                int n=Game.Era.factions.Length;ChooseFaction((owner+(y==0?1:-y)+n)%n);return true;
            }
            if(page==Page.March && x!=0){ChoosePath(route+x);return true;}
            if(Press(Binding.Next) || x!=0)
            {
                int idx=Array.FindIndex(Atlas.Sites,s=>s.id==Game.view.selected);
                int n=Atlas.Sites[(idx+(x==0?1:x)+Atlas.Sites.Length)%Atlas.Sites.Length].id;
                Go(Page.City);SelectTown(n);return true;
            }
            if(y!=0){UI.Cycle(-y);return true;}
            float horizontal=(Hold(Binding.East)?1:0)-(Hold(Binding.West)?1:0);
            float vertical=(Hold(Binding.North)?1:0)-(Hold(Binding.South)?1:0);
            if(horizontal!=0 || vertical!=0)
            {
                float step=Time.unscaledDeltaTime*13/Game.view.zoom;
                Game.view.east+=horizontal*step;Game.view.north+=vertical*step;ClampCamera();redraw=true;
                return true;
            }
            return false;
        }
    }
}
