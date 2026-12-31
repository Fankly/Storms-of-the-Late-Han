using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using static Han.Client.Palette;
using Object = UnityEngine.Object;

namespace Han.Client
{
    public enum Face { Sans, Serif, Brush }
    public enum Tone { Paper, Night, Active, Confirm, Quiet, Disabled, Alert }

    public sealed class Control
    {
        public string id, name, help;
        public Action action;
        public Rect rect;
        public bool scroll, map;
    }

    // A retained uGUI canvas with a shared hit list for keyboard, mouse and scene tests.
    // Layout coordinates are points measured from the upper left of the window.
    public sealed class Desktop
    {
        readonly Canvas canvas;
        readonly RectTransform root;
        readonly Font[] fonts;
        readonly List<Control> controls = new List<Control>();
        readonly List<Graphic> pool = new List<Graphic>();
        readonly List<Text> labels = new List<Text>();
        int graphicIndex, labelIndex;
        RectTransform viewport, scrollParent;
        RectTransform current;
        Glyph focusMark, hotMark, thumb;
        string shortcutId;
        Graphic shortcutBox, shortcutText;
        public float W {get;private set;}
        public float H {get;private set;}
        public float Scale {get;private set;}
        public float Side => Mathf.Min(378, Mathf.Max(318,W*.282f));
        public float Margin => W>1140 ? 20 : 12;
        public float Edge => W - Side - Margin;
        public Rect Clip {get;private set;}
        public float Offset {get;private set;}
        public float MaxScroll {get;private set;}
        public Control Hot {get;private set;}
        public Control Focus {get;private set;}
        public bool ShowFocus {get;private set;}
        public IReadOnlyList<Control> Controls => controls;
        public bool IsInScroll => current==scrollParent;
        public RectTransform Root => root;
        public static Rect Pad(Rect r,float x,float y) => new Rect(r.x+x,r.y+y,r.width-2*x,r.height-2*y);
        public static Rect Center(Vector2 v,float w,float h) => new Rect(v.x-w*.5f,v.y-h*.5f,w,h);
        public static Rect At(float x,float y,float w,float h) => new Rect(x,y,w,h);
        public static Rect OffsetBy(Rect r,float x,float y) => new Rect(r.x+x,r.y+y,r.width,r.height);

        public Desktop(Transform parent)
        {
            var go = new GameObject("汉末风暴 · 桌面",typeof(RectTransform),typeof(Canvas));
            go.transform.SetParent(parent,false);
            canvas = go.GetComponent<Canvas>(); canvas.renderMode=RenderMode.ScreenSpaceOverlay;
            root = (RectTransform)go.transform;
            fonts = new[] { "Script","Inscription","Brush" }.Select(f=>Resources.Load<Font>("Han/Fonts/Han"+f)).ToArray();
            viewport = Node("侧栏滚动区",root); viewport.gameObject.AddComponent<RectMask2D>();
            scrollParent = Node("命令与详情",viewport);
            focusMark = CreateGlyph(root,"键盘焦点");hotMark = CreateGlyph(root,"指针反馈");
            thumb = CreateGlyph(root,"滚动位置");
            Size();
        }
        public void Size()
        {
            // Keep the desktop layout at small sizes. Let the side panel scroll before
            // scaling the fixed header and footer any further.
            Scale = Mathf.Min(Mathf.Clamp(Mathf.Min(Screen.width/1280f,Screen.height/720f),.8125f,2.5f),
                Screen.width/1040f,Screen.height/550f);
            W = Screen.width/Scale; H = Screen.height/Scale;canvas.scaleFactor=Scale;
        }
        public bool Resized => Mathf.Abs(W*Scale-Screen.width)>1 || Mathf.Abs(H*Scale-Screen.height)>1;
        static RectTransform Node(string label,RectTransform parent)
        {
            var n=(RectTransform)new GameObject(label,typeof(RectTransform)).transform;
            n.SetParent(parent,false);
            n.anchorMin = n.anchorMax = new Vector2(0,1);n.pivot=new Vector2(.5f,.5f);
            return n;
        }
        static void Place(RectTransform n,Rect r,float rotation=0)
        {
            n.anchoredPosition = new Vector2(r.center.x,-r.center.y);
            n.sizeDelta = r.size;
            n.localRotation = rotation==0 ? Quaternion.identity : Quaternion.Euler(0,0,rotation);
        }
        static Glyph CreateGlyph(RectTransform parent,string title) => Node(title,parent).gameObject.AddComponent<Glyph>();
        static void Attach(Graphic g,RectTransform into,Rect r,float rotation=0)
        {
            if(g.transform.parent!=into) g.transform.SetParent(into,false);
            if(!g.gameObject.activeSelf)g.gameObject.SetActive(true);
            g.transform.SetAsLastSibling(); Place(g.rectTransform,r,rotation);
        }
        public void Begin()
        {
            current=root;Size(); controls.Clear();hotMark.gameObject.SetActive(false); focusMark.gameObject.SetActive(false);
            thumb.gameObject.SetActive(false);viewport.gameObject.SetActive(false);
            Clip=default;Hot=Focus=null; MaxScroll=0;graphicIndex=labelIndex=0;shortcutId=null;
        }
        public void BeginScroll(Rect rect)
        {
            Clip=rect;viewport.gameObject.SetActive(true);viewport.SetAsLastSibling();Place(viewport,rect);
            current=scrollParent;
        }
        public void EndScroll(float contentBottom)
        {
            current=root;MaxScroll=Mathf.Max(0,contentBottom-Clip.yMax);
            ScrollTo(Offset);
        }
        public void ScrollTo(float value)
        {
            Offset=Mathf.Clamp(value,0,MaxScroll);
            Place(scrollParent,new Rect(-Clip.x,-Clip.y-Offset,W,H));
            thumb.gameObject.SetActive(MaxScroll>0);
            if(MaxScroll>0)
            {
                float len=Clip.height*Clip.height/(Clip.height+MaxScroll);
                Place(thumb.rectTransform,new Rect(Clip.xMax-4,Clip.y+(Clip.height-len)*Offset/MaxScroll,3,len));
                thumb.Set(Mark.Block,Hex(0xA08450),1,default);thumb.transform.SetAsLastSibling();
            }
            ShowMark(Focus,focusMark,true); ShowMark(null,hotMark,false);Hot=null;
        }
        public void End(string requested,string fallback,bool keyboard)
        {
            for(int i=graphicIndex;i<pool.Count;i++)pool[i].gameObject.SetActive(false);
            for(int i=labelIndex;i<labels.Count;i++)labels[i].gameObject.SetActive(false);
            var focus=Find(requested)??Find(fallback)??controls.FirstOrDefault(c=>!c.map);
            Select(focus,keyboard);
        }
        public Glyph Shape(Rect r, Mark mark,Color color,float stroke=1.5f,float rotate=0,Color end=default)
        {
            if (graphicIndex==pool.Count) pool.Add(CreateGlyph(current,"符号"));
            var g=(Glyph)pool[graphicIndex++];Attach(g,current,r,rotate);g.Set(mark,color,stroke,end);return g;
        }
        public void Fill(Rect r,Color color) => Shape(r,Mark.Block,color);
        public void Grad(Rect r,Color a,Color b,bool vertical=true)=>Shape(r,vertical?Mark.Vertical:Mark.Horizontal,a,1,0,b);
        public void Stroke(Rect r,Color color,float width=1) => Shape(r,Mark.Border,color,width);
        public void Line(float x,float y,float w,Color color,float h=1) => Fill(At(x,y,w,h),color);
        public Text Say(Rect r,string value,float size,Color color,TextAnchor align=TextAnchor.MiddleLeft,Face face=Face.Sans,bool wrap=false)
        {
            if(labelIndex==labels.Count)
            {
                var item=Node("文字",current).gameObject.AddComponent<Text>();
                item.raycastTarget=false; item.supportRichText=false;
                item.verticalOverflow=VerticalWrapMode.Overflow;
                labels.Add(item);
            }
            var t=labels[labelIndex++];Attach(t,current,r);
            t.gameObject.name=value??"";
            t.font=fonts[(int)face];t.fontSize=Mathf.RoundToInt(size);t.color=color;t.alignment=align;
            t.horizontalOverflow=wrap?HorizontalWrapMode.Wrap:HorizontalWrapMode.Overflow;
            t.lineSpacing=1.07f;
            t.text=value ?? "";return t;
        }
        public Text CenterText(Rect r,string text,float size,Color c,Face f=Face.Sans) => Say(r,text,size,c,TextAnchor.MiddleCenter,f);
        public void BannerMark(Rect r,string value,Color color)
        {
            Shape(OffsetBy(r,1,2),Mark.Pennon,Fade(Deep,.33f));Shape(r,Mark.Pennon,color);
            Line(r.x+1,r.y+2,r.width-2,Gold,1);
            CenterText(new Rect(r.x,r.y,r.width,r.height*.827f),value,Mathf.Floor(r.width*.61f),Snow,Face.Serif);
        }
        public void Paper(Rect r)
        {
            for(int i=1;i<=4;i++)Fill(OffsetBy(Pad(r,-i*1.5f,-i*1.6f),.6f,4.4f),Fade(Deep,.113f));
            Grad(r,Hex(0xF7EDD4),Hex(0xEDE0BE));
            Shape(r,Mark.Stripes,Fade(Hex(0x846834),.049f));
            Stroke(r,Deep,2);Shape(Pad(r,5,5),Mark.Corner,Hex(0xAA8851),1.06f);
        }
        public void Night(Rect r)
        {
            Grad(r,Hex(0x1C4446),Hex(0x0E272C));
            Shape(r,Mark.Stripes,Fade(Deep,.18f));Stroke(r,Gold,1.1f);
        }
        public void Rule(float x,float y,float length)
        {
            Line(x,y,length,Fade(Hex(0x94784B),.47f));
            Shape(At(x,y-2.5f,6,6),Mark.Diamond,Hex(0xA78750));
            Shape(At(x+length-6,y-2.5f,6,6),Mark.Diamond,Hex(0xA78750));
        }
        public Control Register(string id,Rect rect,string name,Action action,string help="",bool map=false)
        {
            var c=new Control{id=id,rect=rect,name=name,action=action,help=help,scroll=IsInScroll,map=map};
            controls.Add(c);return c;
        }
        public Control Button(string id,Rect rect,string name,Action action,Tone tone=Tone.Paper,Mark icon=Mark.Block,string help="",int size=16)
        {
            bool primary=tone==Tone.Confirm;bool dim=tone==Tone.Disabled;
            bool dark=primary||tone==Tone.Night||tone==Tone.Active||tone==Tone.Alert;
            Color text=dim ? Hex(0x7A796B) : dark ? Snow:Ink;
            if(primary||tone==Tone.Alert)
            {
                Fill(OffsetBy(rect,0,2),Hex(0x773321));Grad(rect,Hex(0xC55332),Hex(0xA23624));
                Shape(Pad(rect,3,3),Mark.Corner,Hex(0xEEBC74),1);
            }
            else if(dark)
            {
                Grad(rect,tone==Tone.Active ? Hex(0x337168):Ink,tone==Tone.Active ? Hex(0x1A514D):Dark);
                Stroke(rect,tone==Tone.Active?Gold:Fade(Gold,.62f));
            }
            else if(tone!=Tone.Quiet)
            {
                Fill(rect,dim?Fade(Quiet,.08f):Fade(Snow,.46f));Stroke(rect,Fade(Hex(0x967B4E),dim?.35f:.64f));
            }
            if(icon!=Mark.Block)
            {
                float z=Mathf.Min(rect.height-9,20);
                float ix=name.Length==0 ? rect.center.x : rect.center.x-(size*name.Length+8)*.5f;
                Shape(Center(new Vector2(ix,rect.center.y),z,z),icon,dark?Bright:dim?Quiet:Jade,1.6f);
            }
            if(name.Length>0)CenterText(OffsetBy(rect,icon==Mark.Block?0:13,0),name,size,text,primary?Face.Serif:Face.Sans);
            return Register(id,rect,name.Length==0?help:name,action,help);
        }
        public Control Find(string id) => string.IsNullOrEmpty(id) ? null : controls.Find(c=>c.id==id);
        public Rect Bounds(Control c) => c.scroll ? OffsetBy(c.rect,0,-Offset):c.rect;
        public Control AtPoint(Vector2 mouse)
        {
            for(int i=controls.Count-1;i>=0;i--)
            {
                var c=controls[i];
                if((!c.scroll||Clip.Contains(mouse)) && Bounds(c).Contains(mouse))return c;
            }
            return null;
        }
        void ShowMark(Control c,Glyph g,bool keyboard)
        {
            bool visible=c!=null && (keyboard?ShowFocus:true);
            if(visible && c.scroll)
            {
                Rect r=Bounds(c);visible=r.yMax<=Clip.yMax+1 && r.yMin>=Clip.yMin-1;
            }
            g.gameObject.SetActive(visible);if(!visible)return;
            g.transform.SetAsLastSibling();
            Place(g.rectTransform,Pad(Bounds(c),1,1));
            g.Set(keyboard?Mark.Corner:Mark.Border,keyboard?Hex(0xF49A20):Hex(0xFFC45F),keyboard?2.2f:1.75f,default);
        }
        public void Hover(Control c)
        {
            if(c==Hot)return;
            Hot=c;ShowMark(c,hotMark,false);
        }
        public void Select(Control c,bool keyboard)
        {
            Focus=c;ShowFocus=keyboard;
            if(shortcutId!=null)
            {
                bool show=c?.id==shortcutId;
                shortcutBox.gameObject.SetActive(show);
                shortcutText.gameObject.SetActive(show);
            }
            if(c!=null && c.scroll && keyboard)
            {
                var r=Bounds(c);
                if(r.y<Clip.y)ScrollTo(Offset+r.y-Clip.y);
                else if(r.yMax>Clip.yMax)ScrollTo(Offset+r.yMax-Clip.yMax);
            }
            ShowMark(c,focusMark,true);
        }
        public void Shortcut(string id,Rect rect,string key)
        {
            shortcutId=id;
            shortcutBox=Shape(rect,Mark.Border,Fade(Bright,.74f),1);
            shortcutText=CenterText(rect,key,11,Bright);
        }
        public void Cycle(int step)
        {
            if(controls.Count==0)return;
            int i=controls.IndexOf(Focus);
            for(int k=0;k<controls.Count;k++)
            {
                i=(i+step+controls.Count)%controls.Count;
                if(!controls[i].map) break;
            }
            Select(controls[i],true);
        }
        public void ConstrainToModal()
        {
            controls.Clear();Clip=default;MaxScroll=0;thumb.gameObject.SetActive(false);
        }
    }
}
