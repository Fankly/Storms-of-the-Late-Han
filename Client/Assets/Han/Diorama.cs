using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using static Han.Client.Palette;
using Object = UnityEngine.Object;

namespace Han.Client
{
    // Every visible asset is sourced from the two Blender exports, including the tile and base.
    public sealed class Diorama : IDisposable
    {
        readonly Dictionary<string, Mesh> meshes = new Dictionary<string, Mesh>();
        readonly Dictionary<int, Renderer> towns = new Dictionary<int, Renderer>();
        readonly Dictionary<int, Renderer> flags = new Dictionary<int, Renderer>();
        readonly Dictionary<int, Renderer> roads = new Dictionary<int, Renderer>();
        readonly Dictionary<int, Transform> soldiers = new Dictionary<int, Transform>();
        readonly Dictionary<int, Renderer> bases = new Dictionary<int, Renderer>();
        readonly Dictionary<int, GameObject> cover = new Dictionary<int, GameObject>();
        readonly Renderer[] tiles = new Renderer[Battle.Cells];
        readonly Color[] terrain = new Color[Battle.Cells];
        readonly float[] heights = new float[Battle.Cells];
        readonly Material material;
        readonly MaterialPropertyBlock block = new MaterialPropertyBlock();
        readonly Transform root;
        public readonly Camera Camera;
        readonly bool tactics;
        public float WorldPerPoint { get; private set; }
        public float Slope => Mathf.Sin(Camera.transform.eulerAngles.x * Mathf.Deg2Rad);
        float scale;
        public int ActiveMeshes => root.childCount;
        public static Vector3 Town(int id)
        {
            var p = Atlas.At(id);
            return new Vector3(p.x,.071f,p.north);
        }
        public Vector3 Cell(int p) => new Vector3(Battle.X(p) - 5, heights[p], Battle.Y(p) - 5);
        public Vector2 Project(Vector3 point)
        {
            var screen = Camera.WorldToScreenPoint(point);
            return new Vector2(screen.x, Screen.height - screen.y) / scale;
        }
        public int HitCell(Vector2 mouse)
        {
            // The front-most raised plate wins if the slanted projection overlaps a neighbour.
            float w = .5f / WorldPerPoint;
            for (int p = 0; p < Battle.Cells; p++)
            {
                Vector2 d = mouse - Project(Cell(p));
                if (Mathf.Abs(d.x) <= w && Mathf.Abs(d.y) <= w * Slope + .45f) return p;
            }
            return -1;
        }
        public int HitTown(Vector2 mouse)
        {
            float w = 1.12f / WorldPerPoint;
            foreach (var site in Atlas.Sites)
            {
                Vector2 d = mouse - Project(Town(site.id) + Vector3.up*.29f);
                if (Mathf.Abs(d.x) < w && Mathf.Abs(d.y) < w*.83f) return site.id;
            }
            return 0;
        }
        public Vector3 ActorPosition(int index) => soldiers[index].position;

        public Diorama(bool fight, Campaign game)
        {
            tactics = fight;
            root = new GameObject(fight ? "交战地" : "天下九城").transform;
            Camera = new GameObject("北向正交镜头", typeof(Camera), typeof(AudioListener)).GetComponent<Camera>();
            Camera.tag = "MainCamera";
            Camera.transform.SetParent(root);
            Camera.orthographic = true; Camera.nearClipPlane = .1f; Camera.farClipPlane = 95;
            Camera.backgroundColor = Dark;
            Camera.clearFlags = CameraClearFlags.SolidColor;
            Camera.allowHDR = false; Camera.allowMSAA = true;
            Camera.transform.rotation = Quaternion.Euler(fight ? 56 : 48, 0, 0);
            Camera.GetUniversalAdditionalCameraData().renderShadows = true;
            var light = new GameObject("斜阳", typeof(Light)).GetComponent<Light>();
            light.transform.SetParent(root);
            light.type = LightType.Directional; light.intensity = 1;
            light.transform.rotation = Quaternion.Euler(48, 38, 0);
            light.shadows = LightShadows.Soft; light.shadowStrength = .86f;
            light.shadowNormalBias = .18f; light.shadowBias = .08f;
            RenderSettings.sun = light;
            material = new Material(Resources.Load<Shader>("Han/Pigment"));
            ReadMeshes("Miniatures");
            if (fight) MakeBoard(game.battle);
            else MakeWorld();
        }

        void ReadMeshes(string file)
        {
            var kit = Resources.Load<GameObject>("Han/Models/" + file);
            foreach (var filter in kit.GetComponentsInChildren<MeshFilter>()) meshes[filter.name] = filter.sharedMesh;
        }

        Renderer Put(string name, Vector3 position, float size = 1, float angle = 0, Transform parent = null)
        {
            var obj = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
            obj.transform.SetParent(parent ? parent : root, false);
            obj.transform.localPosition = position;
            obj.transform.localScale = Vector3.one * size;
            obj.transform.localRotation = Quaternion.Euler(0,angle,0);
            obj.GetComponent<MeshFilter>().sharedMesh = meshes[name];
            var renderer = obj.GetComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.lightProbeUsage = LightProbeUsage.Off;
            renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return renderer;
        }

        void Paint(Renderer r, Color color, Color glow = default, bool water = false, bool wind = false)
        {
            block.Clear();
            block.SetColor("_Pigment",color);
            block.SetColor("_Glow",glow);
            if (wind) block.SetFloat("_Wind",1);
            if (water) block.SetFloat("_Water",1);
            r.SetPropertyBlock(block);
        }

        void MakeWorld()
        {
            ReadMeshes("Atlas");
            foreach (string key in new[] { "Relief", "Fields", "Groves", "Landmarks", "Sails", "Water" })
            {
                var part = Put(key, Vector3.zero);
                if (key == "Water")
                {
                    Paint(part, Color.white, water:true);
                    part.shadowCastingMode = ShadowCastingMode.Off;
                }
            }
            foreach (var road in Atlas.Roads)
            {
                var r = Put("Road" + road.id.ToString("00"),Vector3.zero);
                r.shadowCastingMode = ShadowCastingMode.Off;
                roads.Add(road.id,r);
            }
            foreach (var s in Atlas.Sites)
            {
                var t = Put("Town", Town(s.id),1.09f);
                towns[s.id] = t;
                flags[s.id] = Put("Flag", Town(s.id) + new Vector3(.58f,.18f,.29f),1.36f);
            }
        }

        public void Frame(Rect area, float uiScale, ViewState view)
        {
            scale = uiScale;
            float w = Screen.width / scale, h = Screen.height / scale;
            float span = tactics ? Mathf.Max(11.7f/area.width, (11.5f*Slope+.62f)/area.height) :
                Mathf.Max(26.84f/area.width, (17.65f*Slope+1.1f)/area.height)/view.zoom;
            WorldPerPoint = span;
            Camera.orthographicSize = span*h*.5f;
            Vector3 focus = tactics ? Vector3.up*.27f : new Vector3(view.east,.32f,view.north);
            var t = Camera.transform;
            t.position = focus - t.forward*31 + t.right*((w*.5f-area.center.x)*span) + t.up*((area.center.y-h*.5f)*span);
        }

        public void SyncWorld(Campaign g, int[] path)
        {
            foreach (var city in g.cities)
            {
                int n = city.id;
                bool focus = g.view.selected == n;
                bool capital = g.Capital(city.owner) == n;
                towns[n].GetComponent<MeshFilter>().sharedMesh = meshes[capital ? "Capital" : "Town"];
                var color = Banner(g.Faction(city.owner));
                Paint(towns[n], Color.white, focus ? Hex(0x654716) : default);
                Paint(flags[n],color*1.56f,wind:true);
            }
            foreach (var r in Atlas.Roads)
            {
                bool along = path != null && Enumerable.Range(1, path.Length-1).Any(i => Atlas.Link(path[i-1],path[i]) == r);
                bool ours = g.City(r.a).owner == g.player && g.City(r.b).owner == g.player;
                bool focus = path == null && r.Other(g.view.selected) > 0;
                var color = along ? Hex(0xFFE074) : focus ? Hex(0xFFE19C) : ours ? Hex(0xD5E9BD) : Hex(0xDDBF9B);
                Paint(roads[r.id], color, along ? Hex(0xFFA823) : focus ? Hex(0x75541B) : default);
            }
        }

        static Color Ground(Tile tile)
        {
            switch (tile)
            {
                case Tile.Bridge: case Tile.Water: return Hex(0x4D989F);
                case Tile.Ford: return Hex(0x90CDB8);
                case Tile.Hill: return Hex(0xAF9A67);
                case Tile.Forest: return Hex(0x628358);
                case Tile.Rock: return Hex(0x6F8270);
                case Tile.Road: case Tile.Gate: return Hex(0xE3BA7B);
                case Tile.Court: case Tile.Wall: return Hex(0xC0AB8D);
                default: return Hex(0xA9B774);
            }
        }

        void MakeBoard(Battle b)
        {
            var rng = new System.Random(b.seed);
            float R() => (float)rng.NextDouble();
            var table = Put("Tile", new Vector3(0,-.29f,0));
            table.transform.localScale = new Vector3(74,1,54); Paint(table,Hex(0x415C46));
            // Scenery outside the playable boundary is lower and darker than the grid.
            for (int j=-9;j<=10;j++)
            for (int i=-13;i<=13;i++)
            {
                if (Math.Abs(i)<=5 && Math.Abs(j)<=5) continue;
                float edge = Mathf.Max(Mathf.Abs(i), Mathf.Abs(j));
                int p = Battle.P(Mathf.Clamp(i+5,0,10),Mathf.Clamp(j+5,0,10));
                var tile = b.tiles[p];
                var pt = new Vector3(i,-.234f,j);
                if (tile == Tile.Water)
                {
                    var water = Put("Tile",pt+Vector3.up*.13f,1.07f);
                    Paint(water,Hex(0x427376),water:true);
                    continue;
                }
                if (tile == Tile.Road || edge<6 || R()<.3f) continue;
                var kind = R() < .38f ? "Rock" : R()<.86f ? "Pine" : "Maple";
                var prop = Put(kind,pt + new Vector3(R()*.52f,0,R()*.35f),(.78f+R()*.94f)*(edge<=6?.56f:1.32f),R()*360);
                if (kind == "Rock" && edge>=7) prop.transform.localScale *= 1.69f;
            }
            for (int p=0;p<Battle.Cells;p++)
            {
                Tile t = b.tiles[p];
                bool water = t==Tile.Water || t==Tile.Bridge || t==Tile.Ford;
                float height = water ? -.078f : t==Tile.Hill ? .17f : t==Tile.Court ? .052f : 0;
                Vector3 v = new Vector3(Battle.X(p)-5,height,Battle.Y(p)-5);
                heights[p] = t == Tile.Bridge ? .075f : height;
                var cell = Put("Tile",v); tiles[p] = cell;
                terrain[p] = Ground(t)*(.963f+R()*.073f);
                Paint(cell,terrain[p],water:water);
                bool Lane(int n) => b.tiles[n]==Tile.Wall || b.tiles[n]==Tile.Gate || b.tiles[n]==Tile.Rock;
                bool horizontal = Battle.Around(p).Any(n=>Lane(n) && Battle.Y(n)==Battle.Y(p));
                if (t==Tile.Wall) Put("Rampart",v,1,horizontal?0:90);
                if (t==Tile.Gate) cover[p] = Put("Gate",v,1,horizontal?0:90).gameObject;
                if (t==Tile.Rock) Put("Rock",v,1.1f,R()*360);
                if (t==Tile.Bridge)
                {
                    bool east = Battle.Around(p).Any(n=>b.tiles[n]==Tile.Bridge && Battle.Y(n)==Battle.Y(p));
                    Put("Bridge",v+Vector3.up*.064f,1,east?90:0);
                }
                if (t==Tile.Ford)
                    for (int k=-1;k<=1;k++) Put("Rock",v+new Vector3(k*.244f,-.014f,R()*.252f),.14f,R()*360);
                if (t==Tile.Forest)
                {
                    Put("Pine",v+new Vector3(-.296f,0,.245f),.68f);
                    Put(R()<.57f ? "Maple" : "Pine",v+new Vector3(.271f,0,.276f),.54f);
                    Put("Pine",v+new Vector3(-.301f,0,-.16f),.36f);
                }
                if (p==b.objective)
                {
                    var banner = Put("Flag", v+new Vector3(-.32f,.01f,.28f),.79f);
                    Paint(banner,Hex(0xD9511E),wind:true);
                }
            }
            foreach (var u in b.units)
            {
                var holder = new GameObject(u.Label+" · "+u.officer).transform;
                holder.SetParent(root); soldiers[u.index]=holder;
                var disc = Put("Dais",Vector3.zero,1.04f,0,holder);
                bases[u.index]=disc;
                var figure = Put(u.type.ToString(),Vector3.up*.089f,u.type==Arm.Horse?.715f:.805f,0,holder);
                Color banner = u.attack==b.humanAttacks ? Hex(0x18CEC2) : Hex(0xED4629);
                Paint(figure,banner);
                float facing = 180 + b.side*90 + (u.attack ? 180 : 0);
                holder.rotation=Quaternion.Euler(0,facing+21,0);
            }
        }

        public void SyncCombat(Battle b, int selected)
        {
            foreach (var kv in cover) kv.Value.SetActive(b.At(kv.Key)==null);
            foreach (var u in b.units)
            {
                var t = soldiers[u.index]; t.gameObject.SetActive(u.count>0);
                t.position=Cell(u.pos);
                Color color = u.attack==b.humanAttacks ? Hex(0x10C0B8) : Hex(0xEC4A2C);
                Paint(bases[u.index],u.done ? color*.68f : color,u.index==selected ? Hex(0x906223) : default);
            }
        }

        public void Animate(int index, Vector3 point, Vector3 heading)
        {
            var t = soldiers[index]; t.position=point;heading.y=0;
            if (heading.sqrMagnitude>.001f) t.rotation=Quaternion.LookRotation(-heading);
        }
        public void Dispose()
        {
            if (root) Object.Destroy(root.gameObject);
            if (material) Object.Destroy(material);
        }
    }
}
