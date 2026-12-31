using System;
using System.Collections.Generic;
using UnityEngine;

namespace Han.Client
{
    public enum Cue { Select, Cancel, Order, Move, Strike, Start, Win, Defeat, Error, Next }

    public sealed class Cues : IDisposable
    {
        readonly AudioSource emitter;
        readonly Dictionary<Cue,AudioClip> clips = new Dictionary<Cue,AudioClip>();
        public bool muted;
        public Cues(GameObject host)
        {
            emitter=host.AddComponent<AudioSource>();emitter.spatialBlend=0;emitter.playOnAwake=false;
            Create(Cue.Select,.103f,.04f,830,1245);
            Create(Cue.Cancel,.095f,.02f,467,311);
            Create(Cue.Move,.138f,.32f,165,116);
            Create(Cue.Strike,.285f,.68f,126,79,1201,3021);
            Create(Cue.Order,.302f,.26f,98,147,440,660);
            Create(Cue.Start,.61f,.13f,196,294,392,588);
            Create(Cue.Win,.82f,.06f,294,440,587,880);
            Create(Cue.Defeat,.56f,.14f,262,196,165,131);
            Create(Cue.Error,.151f,.055f,151,122);
            Create(Cue.Next,.32f,.1f,330,440,660);
        }
        void Create(Cue id,float length,float noise,params float[] notes)
        {
            const int rate=44100;
            var random=new System.Random((int)id+1);
            float[] samples=new float[(int)(rate*length)];double smooth=0;
            for(int i=0;i<samples.Length;i++)
            {
                double t=i/(double)rate, mix=0;
                for(int n=0;n<notes.Length;n++)
                {
                    double u=t-n*length/(id==Cue.Strike?52:8);
                    if(u<0)continue;
                    double phase=2*Math.PI*notes[n]*u;
                    mix+=(Math.Sin(phase)+.21*Math.Sin(phase*2.012)+.1*Math.Sin(phase*3.21))*Math.Min(1,u*800)*Math.Exp(-u/length*8);
                }
                smooth=.34*smooth+.66*(random.NextDouble()*2-1);
                samples[i]=(float)((mix/notes.Length + smooth*noise*Math.Exp(-t/length*12))*Math.Min(1,(length-t)*200));
            }
            var clip=AudioClip.Create(id.ToString(),samples.Length,1,rate,false);clip.SetData(samples,0);clips.Add(id,clip);
        }
        public void Play(Cue id) { if(!muted) emitter.PlayOneShot(clips[id],id==Cue.Select?.21f:.48f); }
        public void Dispose() { foreach(var clip in clips.Values) UnityEngine.Object.Destroy(clip); }
    }
}
