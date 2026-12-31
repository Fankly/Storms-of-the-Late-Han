using UnityEditor;
using UnityEngine;

namespace Han.Editor
{
    sealed class HanImporter : AssetPostprocessor
    {
        void OnPreprocessModel()
        {
            if (!assetPath.StartsWith("Assets/Resources/Han/Models/")) return;
            var model = (ModelImporter)assetImporter;
            model.importAnimation = false;
            model.importCameras = false;
            model.importLights = false;
            model.materialImportMode = ModelImporterMaterialImportMode.None;
            model.importNormals = ModelImporterNormals.Import;
            model.importTangents = ModelImporterTangents.None;
            model.meshCompression = ModelImporterMeshCompression.Off;
            model.bakeAxisConversion = true;
            model.isReadable = false;
        }

        [MenuItem("汉末风暴/检查模型")]
        public static void Inspect()
        {
            foreach (string key in new[] { "Atlas", "Miniatures" })
            {
                string path = "Assets/Resources/Han/Models/" + key + ".fbx";
                AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceUpdate);
                var asset = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                foreach (var f in asset.GetComponentsInChildren<MeshFilter>())
                {
                    var m = f.sharedMesh;
                    Debug.Log($"Han mesh {f.name} {m.bounds} world {f.GetComponent<Renderer>().bounds} rot {f.transform.rotation.eulerAngles} scale {f.transform.lossyScale} colour {m.HasVertexAttribute(UnityEngine.Rendering.VertexAttribute.Color)}");
                }
            }
        }
    }
}
