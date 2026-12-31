using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using static Han.Client.Desktop;
using static Han.Client.Palette;

namespace Han.Client
{
    public sealed partial class GameRoot
    {
        sealed class Dialog
        {
            public string title,text,label,focus;
            public Action confirm;
        }
        Text feedback;
        Glyph feedbackShade;
        string feedbackText;
        void Ask(string title,string text,string accept,Action action)
        {
            dialog=new Dialog {title=title,text=text,label=accept,confirm=action,focus=UI.Focus?.id};
            FocusOn("yes");
        }
        void CloseDialog()
        {
            FocusOn(dialog.focus);dialog=null;
        }
        void DialogPanel()
        {
            UI.ConstrainToModal();UI.Fill(At(0,0,W,H),Fade(Deep,.64f));
            float width=Mathf.Min(504,W-36);
            float height=Mathf.Max(252,179+ParagraphHeight(dialog.text,width-68,17));
            var r=At((W-width)/2,(H-height)/2,width,height);
            UI.Paper(r);UI.Night(Pad(At(r.x,r.y,r.width,69),6,6));
            UI.CenterText(At(r.x,r.y+3,r.width,63),dialog.title,24,Bright,Face.Serif);
            UI.Say(At(r.x+34,r.y+76,r.width-68,r.height-158),dialog.text,17,Ink,TextAnchor.MiddleLeft,Face.Sans,true);
            UI.Button("no",At(r.x+32,r.yMax-69,145,44),"取消",CloseDialog,Tone.Paper);
            UI.Button("yes",At(r.x+191,r.yMax-69,r.width-223,44),dialog.label,()=>{var a=dialog.confirm;CloseDialog();a();},Tone.Confirm);
            defaultFocus="yes";
        }
        void DrawFeedback()
        {
            // Opening hints share the zoom row. Battle hints sit outside the grid.
            float x=Opening?150:24;
            tipArea=At(x,H-(Opening?138:111),Mathf.Min(578,MapWidth-x-20),39);
            if(Fighting && !Modal)tipArea=At(261,H-58,MapWidth-461,40);
            if(Modal)tipArea=At(24,H-57,W-48,39);
            feedbackShade=UI.Shape(tipArea,Mark.Block,Fade(Deep,.951f));
            feedback=UI.Say(Pad(tipArea,11,0),"",15,Bright,TextAnchor.MiddleCenter,Face.Sans,true);
            feedbackText="initial";UpdateFeedback();
        }
        void UpdateFeedback()
        {
            var info=keyboardMode?UI.Focus:UI.Hot;
            string s=status;
            if(s==null && !Modal && Settings.hints)
                s=!string.IsNullOrEmpty(info?.help)?info.help:help;
            if(s==null && !Modal)s=battleSummary;
            if(feedbackText==s || feedback==null)return;
            feedbackText=s;feedback.gameObject.SetActive(!string.IsNullOrEmpty(s));
            feedbackShade.gameObject.SetActive(!string.IsNullOrEmpty(s));
            if(string.IsNullOrEmpty(s))return;
            feedback.text=s;
            float h=Mathf.Clamp(ParagraphHeight(s,tipArea.width-24,15)+11,36,98);
            float w=Mathf.Min(tipArea.width,Mathf.Max(142,Measure(s,15)+33));
            var rect=At(tipArea.x,tipArea.yMax-h,w,h);
            void Set(RectTransform t,Rect a) {t.anchoredPosition=new Vector2(a.center.x,-a.center.y);t.sizeDelta=a.size;}
            Set(feedbackShade.rectTransform,rect);Set(feedback.rectTransform,Pad(rect,9,0));
        }
        static float Measure(string s,int size) => s.Split('\n').Max(line=>line.Sum(c=>c<128?.57f:1f))*size;
        static float ParagraphHeight(string s,float width,int size) => s.Split('\n').Sum(t=>Mathf.Max(1,Mathf.Ceil(Measure(t,size)/(width-3))))*(size*1.56f);
        float Paragraph(string text,float y,Color color,int size=15)
        {
            var height=ParagraphHeight(text,B,size);
            UI.Say(At(X,y,B,height),text,size,color,TextAnchor.UpperLeft,Face.Sans,true);return y+height+8;
        }
        void Frame(string title,string subtitle,int actions=1,bool back=true)
        {
            UI.Paper(panel);
            var head=Pad(At(panel.x,panel.y,panel.width,88),6,6);
            UI.Night(head);UI.Shape(At(head.x+3,head.yMax-44,head.width-6,43),Mark.Mountain,Fade(Deep,.36f));
            UI.Say(At(head.x+16,head.y+6,head.width-38,35),title,24,Snow,left,Face.Serif);
            UI.Say(At(head.x+16,head.y+40,head.width-28,28),subtitle,14,Bright);
            if(back)UI.Button("back",At(head.xMax-48,head.y+11,35,32),"",Back,Tone.Night,Mark.Close,"返回 · "+CancelName);
            float inset=panel.width<340?18:23;
            float height=actions==0?0:actions==1?72:actions==2?118:165;
            body=At(panel.x+inset,panel.y+96,panel.width-2*inset,panel.height-106-height);
            footer=At(body.x,body.yMax+12,body.width,Mathf.Max(0,height-21));
            if(actions>0) UI.Rule(body.x,body.yMax+3,body.width);
            UI.BeginScroll(At(panel.x+9,Y-4,panel.width-18,body.height+4));
        }
        void Finish(float y) => UI.EndScroll(y+5);
        Rect Full(float y,float height=39)=>At(X,y,B,height);
        Rect Col(float y,int i,int count,float height=37,float gap=8)
        {
            float w=(B-(count-1)*gap)/count;
            return At(X+i*(w+gap),y,w,height);
        }
        float Heading(string label,float y, string side="")
        {
            UI.Shape(At(X,y+12,7,7),Mark.Diamond,Red);
            UI.Say(At(X+14,y,B-14,30),label,17,Ink,left,Face.Serif);
            if(side.Length>0)UI.Say(Full(y,30),side,13,Quiet,right);
            return y+33;
        }
        float Pair(string name,string value,float y,Color? ink=null,int size=16)
        {
            UI.Say(Full(y,28),name,15,Quiet);UI.Say(Full(y,28),value,size,ink??Ink,right);
            return y+29;
        }
        void Primary(string id,string caption,Action click,string helpText="",string error=null,float y=-1)
        {
            float top=y<0?Floor:y;
            if(error!=null)
            {
                UI.Button(id,Full(top,46),caption,()=>Notify(error,true),Tone.Disabled,help:error);
            }
            else
            {
                UI.Button(id,Full(top,46),caption,click,Tone.Confirm,help:helpText,size:19);
                float badge=Mathf.Max(24,Measure(ConfirmName,11)+9);
                if(badge*2+Measure(caption,19)<B-23)
                {
                    var rect=At(X+B-badge-11,top+13,badge,20);
                    UI.Shortcut(id,rect,ConfirmName);
                }
            }
            defaultFocus=id;
        }
        void ToolsPanel()
        {
            if(page==Page.Options)
            {
                Frame("行旅设置","存档与操作",1);
                float y=Y;
                if(!Opening)
                {
                    UI.Button("save",Col(y,0,2),"手动保存",ManualSave,help:KeyName(Binding.Save)+" · 单独保存当前进度");
                    UI.Button("load",Col(y,1,2),"读取存档",LoadManual,help:KeyName(Binding.Load)+" · 读取手动进度");y+=46;
                }
                else if(File.Exists(Slot)) {UI.Button("load",Full(y),"读取手动存档",LoadManual);y+=47;}
                UI.Button("help",Full(y),"操作说明",()=>Utility(Page.Help),Tone.Active,Mark.Book);y+=47;
                UI.Button("keys",Full(y),"更改快捷键",()=>Go(Page.Keys),Tone.Paper);y+=47;
                void Toggle(string id,string label,bool on,Action flip)
                {
                    UI.Button(id,Full(y,35),label+"    "+(on?"开":"关"),()=>{flip();CommitSettings();},on?Tone.Active:Tone.Paper);
                    y+=42;
                }
                Toggle("quick","快速敌军行动",Settings.quick,()=>Settings.quick=!Settings.quick);
                Toggle("sound","音效",!Settings.muted,()=>Settings.muted=!Settings.muted);
                Toggle("tips","情境提示",Settings.hints,()=>Settings.hints=!Settings.hints);
                if(!Fighting && !Opening)
                {
                    UI.Button("new",Full(y),"另选年代与势力",()=>PreviewEra(Game.era),Tone.Paper,Mark.Flag,"确认开局前将保留原进度");y+=48;
                }
                UI.Button("quit",Full(y,36),"退出游戏",()=>Ask("退出游戏","已完成的命令会自动保存。下次启动时将先显示天下地图。","退出",()=>{PersistView();Application.Quit();}));y+=44;
                Finish(y);Primary("return","返回",Back);
            }
            else if(page==Page.Keys)
            {
                Frame("快捷键","选择一项，再按新键。Tab 切换焦点",2);
                float y=Y;
                for(int i=0;i<Settings.keys.Length;i++)
                {
                    int k=i;string label=Preferences.Caption((Binding)i);
                    var rect=Full(y,34);
                    UI.Fill(rect,binding==i ? Jade : i%2==0?Fade(Snow,.66f):Fade(Gold,.091f));
                    UI.Say(Pad(rect,8,0),label,15,binding==i?Snow:Ink);
                    UI.Say(Pad(rect,8,0),binding==i?"请按键":KeyName((Binding)i),15,binding==i?Bright:Red,right);
                    UI.Register("key."+i,rect,label,()=>{binding=binding==k?-1:k;FocusOn("key."+k);},"点击同一项取消改绑");y+=37;
                }
                Finish(y); UI.Button("resetkeys",Full(Floor,36),"恢复默认键位",()=>{Settings.keys=new Preferences().keys;binding=-1;CommitSettings();Notify("已恢复默认键位");});
                Primary("return","完成",Back,y:Floor+45);
            }
            else if(page==Page.Help)
            {
                Frame("行军手册","按 Tab 浏览命令，Shift + Tab 反向",1);
                float y=Heading("天下",Y);
                y=Paragraph("拖动地图平移，滚轮以指针为中心缩放。点城池或城名查看军情。内政和出兵会用掉一令与一名武将本月的行动。",y,Ink);
                y=Paragraph("仅可经由己城。出发时一次付清军粮。攻下城池可以接通道路，主动撤退会保留战损与粮耗。控制九城即可统一。",y,Ink);
                y=Heading("交战",y);
                y=Paragraph("点己方棋子选队，青色为可达格，红色为敌军射界。点亮格预览，再点一次确认。方向键移格，数字 1 至 3 选队。移动后可攻击、待命或让步兵固守。",y,Ink);
                y=Paragraph("步兵能抵御骑兵，骑兵可快速贴近弓手。弓兵射程 2 至 "+Game.balance.range+" 格，贴身或有墙阻挡时不能射击。林地有掩护，坡地提高伤害，浅滩使部队暴露。",y,Ink);
                y=Paragraph("攻方需歼敌或连续 "+Game.balance.hold+" 个攻方回合末占据要地。守方撑到时限即胜。回到天下可查看军情，交战期间战略时钟暂停。",y,Ink);
                y=Heading("当前快捷键",y);
                for(int i=0;i<Settings.keys.Length;i++)y=Pair(Preferences.Caption((Binding)i),KeyName((Binding)i),y);
                Finish(y); Primary("return","返回",Back);
            }
            else
            {
                Frame("战斗记录",War.place+" · 第 "+War.round+" 轮",1);
                float y=Y;foreach(string line in War.log)y=Paragraph(line,y,Ink);Finish(y);Primary("return","返回战场",Back);
            }
        }
    }
}
