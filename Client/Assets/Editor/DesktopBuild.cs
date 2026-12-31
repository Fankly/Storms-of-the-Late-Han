using System;
using System.IO;
using System.Linq;
using Han.Client;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Han.Editor
{
    public static class DesktopBuild
    {
        const string World = "Assets/Scenes/World.unity";
        const string Battle = "Assets/Scenes/Battlefield.unity";
        public static void Setup()
        {
            foreach (string file in new[] {Battle,World})
            {
                if(File.Exists(file))continue;
                var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
                new GameObject(file==World?"天下 · 入口":"战场 · 入口",typeof(HanEntry));
                if(!EditorSceneManager.SaveScene(scene,file))throw new InvalidOperationException("Failed to save "+file);
            }
            EditorBuildSettings.scenes=new[] { new EditorBuildSettingsScene(World,true),new EditorBuildSettingsScene(Battle,true) };
            AssetDatabase.SaveAssets();
        }
        [MenuItem("汉末风暴/构建/macOS")]
        public static void Mac() => Build(BuildTarget.StandaloneOSX,"Mac/汉末风暴.app",false);
        [MenuItem("汉末风暴/构建/Windows x64")]
        public static void Windows() => Build(BuildTarget.StandaloneWindows64,"Windows/StormsOfTheLateHan.exe",false);
        public static void Review() => Build(BuildTarget.StandaloneOSX,"Review/Han.app",true);
        static void Build(BuildTarget target,string name,bool development)
        {
            string dest=Path.GetFullPath(Path.Combine(Application.dataPath,"../../Builds",name));
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
                scenes=new[] { World,Battle },locationPathName=dest,target=target,
                options=development ? BuildOptions.Development : BuildOptions.None
            });
            if(result.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException("Desktop build failed: "+result.summary.result);
            Debug.Log("Han build OK "+dest+" ("+result.summary.totalSize+" bytes)");
        }
    }
}
