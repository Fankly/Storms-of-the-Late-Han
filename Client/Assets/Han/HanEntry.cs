using UnityEngine;

namespace Han.Client
{
    // Both scenes have an entry. The session survives the scene, the 3D objects do not.
    public sealed class HanEntry : MonoBehaviour
    {
        void Awake()
        {
            if (FindFirstObjectByType<GameRoot>() != null) return;
            var root = new GameObject("汉末风暴 · 常驻会话").AddComponent<GameRoot>();
            string directory = Application.persistentDataPath;
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            if (System.Array.IndexOf(System.Environment.GetCommandLineArgs(),"-hanReview")>=0)
            {
                directory=System.IO.Path.Combine(Application.temporaryCachePath,"HanReview",System.Guid.NewGuid().ToString("N"));
                root.gameObject.AddComponent<ReviewDriver>();
            }
#endif
            root.StartAt(directory);
        }
    }
}
