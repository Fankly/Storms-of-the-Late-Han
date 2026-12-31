using System;
using System.Collections.Generic;
using System.Linq;

namespace Han
{
    public enum Land { Plain, Bank, River, Pass }

    public sealed class Site
    {
        public readonly int id;
        public readonly string name, province, county;
        public readonly float x, north;
        public Site(int id, string name, string province, string county, float x, float north)
        {
            this.id = id; this.name = name; this.province = province; this.county = county;
            this.x = x; this.north = north;
        }
    }

    public sealed class Road
    {
        public readonly int id, a, b;
        public readonly string feature;
        public readonly Land land;
        public readonly float crossing;
        public Road(int id, int a, int b, string feature, Land land = Land.Plain, float crossing = .5f)
        {
            this.id = id; this.a = a; this.b = b; this.feature = feature;
            this.land = land; this.crossing = crossing;
        }
        public string Code => "R" + id.ToString("00");
        public int Other(int n) => n == a ? b : n == b ? a : 0;
        public float Progress(int from) => from == a ? crossing : 1 - crossing;
        // Direction from which the army arrives. North is positive on the strategic map.
        public int Side(int from)
        {
            var p = Atlas.At(from);
            var q = Atlas.At(Other(from));
            return Math.Abs(p.x - q.x) > Math.Abs(p.north - q.north)
                ? (p.x < q.x ? 3 : 1) : (p.north < q.north ? 2 : 0);
        }
        public string Approach(int from) => "北东南西"[Side(from)] + "侧";
    }

    public sealed class Era
    {
        public readonly string title;
        public readonly int year, month;
        public readonly int[] owners;
        public readonly string[] factions, roster;
        public Era(int year, int month, string title, string factions, string owners, params string[] roster)
        {
            this.year = year; this.month = month; this.title = title;
            this.factions = factions.Split(' '); this.owners = owners.Select(c => c - '0').ToArray();
            this.roster = roster;
        }
    }

    public static class Atlas
    {
        // Geographic order is also the column order for every opening below.
        public static readonly Site[] Sites =
        {
            new Site(1, "涿县", "幽州", "涿郡", 5, 13),
            new Site(4, "蓟县", "幽州", "广阳郡", 10.5f, 13.5f),
            new Site(3, "邺县", "冀州", "魏郡", 4, 8),
            new Site(2, "平原县", "青州", "平原郡", 9.7f, 8.8f),
            new Site(14, "濮阳县", "兖州", "东郡", 9.8f, 4),
            new Site(13, "陈留县", "兖州", "陈留郡", 4.1f, 3.7f),
            new Site(12, "雒阳县", "司隶", "河南尹", -1.6f, 4.8f),
            new Site(11, "长安县", "司隶", "京兆尹", -7, 4),
            new Site(16, "南郑县", "益州", "汉中郡", -10.8f, -1)
        };

        public static readonly Road[] Roads =
        {
            new Road(1, 1, 4, "燕地大道"),
            new Road(4, 1, 3, "平原道"),
            new Road(5, 3, 2, "黄河西堤", Land.Bank),
            new Road(7, 14, 2, "平原南渡", Land.River, .46f),
            new Road(10, 3, 12, "孟津", Land.River, .54f),
            new Road(15, 12, 13, "虎牢关", Land.Pass),
            new Road(28, 13, 14, "陈留北渡", Land.River),
            new Road(47, 11, 16, "散关 · 陈仓道", Land.Pass),
            new Road(49, 12, 11, "函谷关 · 潼关", Land.Pass, .6f)
        };

        // Regional playtest snapshots. Each officer is assigned once, in city order.
        public static readonly Era[] Eras =
        {
            new Era(184,1,"黄巾风起","刘备 黄巾军 汉廷 益州","001122223",
                "刘备 关羽 张飞 田豫","张角 张梁 张宝 管亥","何进 卢植 皇甫嵩 朱儁 曹操 孙坚 袁绍 丁原","郤俭 贾龙"),
            new Era(189,12,"群雄并起","曹操 袁绍 董卓 公孙瓒 刘焉","331100224",
                "曹操 夏侯惇 曹仁 夏侯渊","袁绍 颜良 文丑 田丰","董卓 吕布 李儒 牛辅","公孙瓒 赵云 严纲 田楷","刘焉 贾龙"),
            new Era(196,9,"许都新局","曹操 袁绍 吕布 马腾 张鲁","111220034",
                "曹操 荀彧 郭嘉 典韦","袁绍 田丰 颜良 文丑 张郃 沮授","吕布 张辽 陈宫 高顺","马腾 马超","张鲁 张卫"),
            new Era(201,10,"河北争锋","袁绍 曹操 马腾 张鲁","000011123",
                "袁绍 袁谭 袁尚 袁熙 田丰 审配 逢纪 高干","曹操 荀彧 郭嘉 张辽 夏侯惇 于禁","马腾 马超","张鲁 张卫"),
            new Era(208,11,"江上风云","曹操 马超 张鲁","000000012",
                "曹操 曹丕 夏侯惇 曹仁 荀彧 徐晃 张辽 乐进 于禁 许褚 司马懿 张郃 李典 曹洪","马超 韩遂","张鲁 张卫"),
            new Era(219,7,"汉中称王","刘备 曹操","111111110",
                "刘备 魏延","曹操 曹丕 曹仁 夏侯惇 张辽 徐晃 司马懿 张郃 曹洪 许褚 于禁 曹彰 满宠 郭淮 曹真 夏侯尚"),
            new Era(234,9,"三分天下","蜀汉 曹魏","111111110",
                "诸葛亮 姜维","曹叡 司马懿 司马师 司马昭 曹爽 毌丘俭 满宠 田豫 郭淮 夏侯霸 王凌 陈群 王肃 秦朗 孙礼 刘放")
        };
        public static Site At(int id) => Array.Find(Sites, s => s.id == id);
        public static string Name(int id) => At(id)?.name ?? "无";
        public static Road Link(int a, int b) => Array.Find(Roads, r => r.Other(a) == b && b != 0);
        public static IEnumerable<int> Near(int id) => Roads.Select(r => r.Other(id)).Where(n => n != 0);

        // Enumerate simple routes including detours, so the player can choose an approach.
        public static List<int[]> Routes(int start, int end, Func<int, bool> via)
        {
            var result = new List<int[]>();
            var path = new List<int> { start };
            void Visit(int here)
            {
                foreach (int next in Near(here))
                {
                    if (path.Contains(next)) continue;
                    path.Add(next);
                    if (next == end) result.Add(path.ToArray());
                    else if (via(next)) Visit(next);
                    path.RemoveAt(path.Count - 1);
                }
            }
            Visit(start);
            return result.OrderBy(p => p.Length).ToList();
        }
    }
}
