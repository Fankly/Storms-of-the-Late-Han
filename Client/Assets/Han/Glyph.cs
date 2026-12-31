using UnityEngine;
using UnityEngine.UI;

namespace Han.Client
{
    public enum Mark
    {
        Block, Border, Corner, Vertical, Horizontal, Pennon, Coin, Rice, Scroll, Shield, Flag,
        Chevron, Diamond, North, Close, Plus, Minus, Gear, Replay, Sword, Book, Person, Home,
        Ring, Crown, Target, Mountain, Seal, Path, Lotus, Check, Stripes, Arrow, Battle, Cloud
    }

    // Vector linework is confined to functional controls, status symbols and UI framing.
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class Glyph : MaskableGraphic
    {
        Mark symbol;
        float width, w, h;
        Color second;
        VertexHelper vh;
        Rect box;
        public void Set(Mark shape, Color ink, float stroke, Color end)
        {
            symbol = shape; color = ink; width = stroke; second = end;
            raycastTarget = false; SetVerticesDirty();
        }
        Vector2 Point(float x, float y) => new Vector2(box.xMin+x, box.yMax-y);
        void Quad(Vector2 a, Vector2 b, Vector2 c, Vector2 d)
        {
            int i = vh.currentVertCount;
            vh.AddVert(a,color,Vector2.zero);vh.AddVert(b,color,Vector2.zero);
            vh.AddVert(c,color,Vector2.zero);vh.AddVert(d,color,Vector2.zero);
            vh.AddTriangle(i,i+1,i+2);vh.AddTriangle(i,i+2,i+3);
        }
        void Line(float ax,float ay,float bx,float by,float stroke = 0)
        {
            Vector2 a = Point(ax,ay), b = Point(bx,by);
            var v=(b-a).normalized * ((stroke>0 ? stroke : width)*.5f);
            var n=new Vector2(-v.y,v.x);
            Quad(a+n-v*.38f,b+n+v*.38f,b-n+v*.38f,a-n-v*.38f);
        }
        void Trail(params float[] xy)
        {
            for(int i=2; i<xy.Length; i+=2) Line(xy[i-2]*w,xy[i-1]*h,xy[i]*w,xy[i+1]*h);
        }
        void Square(float x,float y,float a,float b)
        {
            Quad(Point(x,y),Point(x+a,y),Point(x+a,y+b),Point(x,y+b));
        }
        void Rhombus(float rx,float ry,float size)
        {
            Quad(Point(rx,ry-size),Point(rx+size,ry),Point(rx,ry+size),Point(rx-size,ry));
        }
        void Arc(float x,float y,float rx,float ry,int count=24,float start=0,float end=360)
        {
            Vector2 p = default;
            for (int i=0;i<=count;i++)
            {
                float a=Mathf.Lerp(start,end,i/(float)count)*Mathf.Deg2Rad;
                var current=new Vector2(x+rx*Mathf.Cos(a), y+ry*Mathf.Sin(a));
                if (i>0) Line(p.x,p.y,current.x,current.y);
                p=current;
            }
        }
        void Frame(float inset,float corner)
        {
            float x=inset,y=inset,r=w-inset,b=h-inset,c=corner;
            Line(x+c,y,r-c,y);Line(r-c,y,r,y+c);Line(r,y+c,r,b-c);Line(r,b-c,r-c,b);
            Line(r-c,b,x+c,b);Line(x+c,b,x,b-c);Line(x,b-c,x,y+c);Line(x,y+c,x+c,y);
        }
        void Peak(float x,float y,float v)
        {
            Vector2 p=Point(x,y);
            Quad(Point(x-v*.81f,h),Point(x-v*.26f,y+v*.22f),p,Point(x+v*.32f,h));
            Quad(p,Point(x+v*.25f,y+v*.32f),Point(x+v*.89f,h),Point(x+v*.44f,h));
        }
        protected override void OnPopulateMesh(VertexHelper output)
        {
            vh=output; vh.Clear(); box=rectTransform.rect;w=box.width;h=box.height;
            float x=w*.5f,y=h*.5f,s=Mathf.Min(x,y);
            switch(symbol)
            {
                case Mark.Block: Square(0,0,w,h);break;
                case Mark.Vertical: case Mark.Horizontal:
                    bool v=symbol==Mark.Vertical;
                    vh.AddVert(Point(0,0),color,Vector2.zero);vh.AddVert(Point(w,0),v ? color:second,Vector2.zero);
                    vh.AddVert(Point(w,h),second,Vector2.zero);vh.AddVert(Point(0,h),v ? second:color,Vector2.zero);
                    vh.AddTriangle(0,1,2);vh.AddTriangle(0,2,3);break;
                case Mark.Border:Frame(width*.5f,0);break;
                case Mark.Corner:
                    Frame(width,7);
                    foreach(int i in new[]{0,1})foreach(int j in new[]{0,1})
                    {
                        float a=i*w,b=j*h,k=i==1?-1:1,l=j==1?-1:1;
                        Line(a,b+16*l,a,b);Line(a,b,a+16*k,b);Rhombus(a+k*6,b+l*6,2.25f);
                    }
                    break;
                case Mark.Seal:Frame(width*.5f,2);Frame(width*2.52f,1);break;
                case Mark.Pennon:
                    Square(0,0,w,h*.72f);Quad(Point(0,h*.72f),Point(w,h*.72f),Point(w,h*.83f),Point(x,h));
                    Quad(Point(0,h*.72f),Point(x,h),Point(0,h*.83f),Point(0,h*.72f));break;
                case Mark.Ring:Arc(x,y,x-width,y-width,72);break;
                case Mark.Coin:Arc(x,y,s*.83f,s*.83f);Arc(x,y,s*.61f,s*.61f);Square(.38f*w,.38f*h,.24f*w,.24f*h);break;
                case Mark.Rice:
                    Trail(.18f,.97f,.47f,.52f,.6f,.23f,.81f,.06f);
                    for(int i=0;i<3;i++)
                    {
                        float a=(.31f+i*.129f)*w,b=(.71f-i*.212f)*h;
                        Line(a,b,a-.111f*w,b-.248f*h,width*1.81f);Line(a,b,a+.25f*w,b-.018f*h,width*1.81f);
                    }break;
                case Mark.Scroll:
                    Trail(.76f,.15f,.23f,.15f,.23f,.85f,.83f,.85f,.83f,.15f,.72f,.15f,.72f,.85f);
                    Trail(.36f,.26f,.36f,.64f);Trail(.54f,.26f,.54f,.55f);Trail(.11f,.85f,.11f,.15f);break;
                case Mark.Shield:
                    Trail(.5f,.06f,.86f,.19f,.82f,.64f,.5f,.94f,.18f,.64f,.14f,.19f,.5f,.06f,.5f,.92f);break;
                case Mark.Flag:Trail(.23f,.93f,.23f,.07f,.68f,.23f,.91f,.15f,.86f,.61f,.63f,.66f,.23f,.53f);break;
                case Mark.Chevron:Trail(.33f,.14f,.695f,.5f,.33f,.86f);break;
                case Mark.Check:Trail(.1f,.51f,.38f,.792f,.89f,.221f);break;
                case Mark.Diamond:Rhombus(x,y,s);break;
                case Mark.North:
                    Arc(x,y,s*.72f,s*.72f,48);Arc(x,y,s*.57f,s*.57f,36);
                    Quad(Point(x,0),Point(w*.62f,h*.61f),Point(x,y),Point(w*.38f,h*.61f));
                    Trail(.5f,1,.38f,.61f,.5f,.72f,.62f,.61f,.5f,1);
                    Line(0,y,w*.251f,y);Line(w*.753f,y,w,y);break;
                case Mark.Plus:Line(x,1,x,h-1);Line(1,y,w-1,y);break;
                case Mark.Minus:Line(1,y,w-1,y);break;
                case Mark.Close:Trail(.19f,.19f,.81f,.81f);Trail(.81f,.19f,.19f,.81f);break;
                case Mark.Gear:
                    Arc(x,y,s*.66f,s*.66f);Arc(x,y,s*.31f,s*.31f);
                    for(int i=0;i<8;i++){float u=Mathf.Cos(i*.7854f)*s,t=Mathf.Sin(i*.7854f)*s;Line(x+u*.65f,y+t*.65f,x+u*.94f,y+t*.94f,width*1.59f);}break;
                case Mark.Replay:Arc(x,y,.39f*w,.36f*h,26,146,410);Trail(.1f,.17f,.11f,.45f,.38f,.38f);break;
                case Mark.Sword:case Mark.Battle:
                    Trail(.12f,.86f,.81f,.15f,.925f,.069f,.825f,.31f,.35f,.73f);Trail(.15f,.48f,.52f,.85f);
                    if(symbol==Mark.Battle){Trail(.86f,.86f,.09f,.09f,.329f,.184f,.74f,.661f);Trail(.83f,.48f,.46f,.85f);}break;
                case Mark.Book:
                    Trail(.49f,.23f,.09f,.11f,.09f,.77f,.49f,.88f,.91f,.77f,.91f,.11f,.49f,.23f,.49f,.88f);break;
                case Mark.Person:Arc(x,.311f*h,.21f*w,.215f*h);Arc(x,.9f*h,.37f*w,.311f*h,12,180,360);break;
                case Mark.Home:
                    Trail(.06f,.82f,.94f,.82f);Trail(.17f,.81f,.17f,.51f,.83f,.51f,.83f,.81f);
                    Trail(.09f,.38f,.25f,.39f,.36f,.14f,.64f,.14f,.75f,.39f,.91f,.38f);
                    Trail(.41f,.8f,.41f,.63f,.59f,.63f,.59f,.8f);break;
                case Mark.Crown:Trail(.19f,.74f,.085f,.22f,.309f,.43f,.5f,.114f,.69f,.43f,.915f,.22f,.81f,.74f,.19f,.74f);Trail(.18f,.89f,.812f,.89f);break;
                case Mark.Target:Arc(x,y,s*.63f,s*.63f);Rhombus(x,y,s*.185f);Line(0,y,.277f*w,y);Line(.723f*w,y,w,y);Line(x,0,x,.277f*h);Line(x,.723f*h,x,h);break;
                case Mark.Path:Trail(.15f,.27f,.74f,.27f,.52f,.06f);Trail(.85f,.73f,.26f,.73f,.48f,.94f);break;
                case Mark.Arrow:Trail(.07f,.5f,.86f,.5f,.52f,.24f);Trail(.86f,.5f,.52f,.76f);break;
                case Mark.Mountain:
                    Peak(.1f*w,.375f*h,.24f*w);Peak(.23f*w,.17f*h,.228f*w);Peak(.32f*w,.56f*h,.21f*w);
                    Peak(.57f*w,.54f*h,.273f*w);Peak(.725f*w,.315f*h,.192f*w);Peak(.83f*w,.024f*h,.289f*w);Peak(.954f*w,.32f*h,.226f*w);break;
                case Mark.Lotus:
                    for(int i=-2;i<=2;i++)
                    {
                        float a=i*.6f;Vector2 d=new Vector2(Mathf.Sin(a),-Mathf.Cos(a))*s;
                        var c=Point(x,h*.82f);var q=new Vector2(d.x,-d.y);var o=new Vector2(q.y,-q.x)*.156f;
                        Quad(c,c+q*.78f+o,c+q*1.54f,c+q*.78f-o);
                    }break;
                case Mark.Stripes:
                    for(float t=0;t<h;t+=3.78f) Square(0,t,w,.49f);break;
                case Mark.Cloud:
                    for (int k=0;k<4;k++)
                    {
                        float radius=(k+1)*h*.106f;
                        Arc(x,h*.52f,radius,radius,20,1,269);
                        Line(x,h*.52f-radius,w*.96f-k*5,h*.52f-radius);
                        Line(x+radius,h*.52f,w*.79f,h*.52f);
                    }break;
            }
            vh=null;
        }
    }
}
