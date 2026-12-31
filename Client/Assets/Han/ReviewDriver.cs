#if DEVELOPMENT_BUILD || UNITY_EDITOR
using System.Collections;
using System.IO;
using UnityEngine;

namespace Han.Client
{
    // An explicit development flag drives the real buttons and takes player screenshots.
    // Uses an isolated temporary directory, never the player's campaign or key preferences.
    sealed class ReviewDriver : MonoBehaviour
    {
        GameRoot root;
        string output;
        IEnumerator Start()
        {
            root=GetComponent<GameRoot>();
            Application.runInBackground=true;
            output=Path.Combine(Path.GetTempPath(),"HanReview");
            var args=System.Environment.GetCommandLineArgs();
            int index=System.Array.IndexOf(args,"-hanReview");
            if(index>=0 && index<args.Length-1)output=args[index+1];
            Directory.CreateDirectory(output);
            yield return new WaitForSecondsRealtime(.6f);
            yield return Capture("opening");
            yield return Click("begin");yield return Capture("world");
            yield return Click("govern");yield return Capture("civic");yield return Click("back");
            yield return Click("military");yield return Click("target.3");yield return Capture("march");
            yield return Click("send");yield return Capture("briefing");
            yield return Click("fight");yield return Capture("battle");
            yield return Click("guard");yield return Click("endturn");yield return Click("yes");
            yield return new WaitForSecondsRealtime(4.5f);yield return Capture("roundTwo");
            yield return Click("retreat");yield return Click("yes");yield return Capture("report");
            yield return Click("acceptReport");yield return Capture("debrief");
            Debug.Log("Han review complete");Application.Quit(0);
        }
        IEnumerator Click(string id)
        {
            var c=root.UI.Find(id);
            if(c==null){Debug.LogError("Missing review control "+id);Application.Quit(2);yield break;}
            c.action();yield return null;yield return null;
            while(root.Loading)yield return null;
            yield return new WaitForSecondsRealtime(.115f);
        }
        IEnumerator Capture(string name)
        {
            yield return new WaitForEndOfFrame();
            var screenshot=ScreenCapture.CaptureScreenshotAsTexture();
            var file=Path.Combine(output,name+".png");
            File.WriteAllBytes(file,screenshot.EncodeToPNG());Destroy(screenshot);
            Debug.Log("Han captured "+name+" "+Screen.width+"x"+Screen.height);
        }
    }
}
#endif
