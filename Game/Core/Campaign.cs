using System;
using System.Collections.Generic;
using System.Linq;

namespace Han
{
    [Serializable]
    public class City
    {
        public int id, owner, troops, grain, gold, farms, commerce, walls, drill;
        public string Name => Atlas.Name(id);
        public int FoodBalance => farms * 12 - troops / 20;
        public int Income => commerce * 5;
    }

    [Serializable]
    public class Officer
    {
        public string name;
        public int owner, city;
        public bool used;
    }

    [Serializable]
    public class Expedition
    {
        public int number, owner, troops, grain, drill;
        public string general;
        public int[] path;
        public int Start => path[0];
        public int From => path[path.Length - 2];
        public int To => path[path.Length - 1];
        public Road Last => Atlas.Link(From, To);
    }

    [Serializable]
    public class Threat
    {
        public int from, to, troops, owner;
        public string Description => Atlas.Name(from) + "来军约 " + troops + "，目标为" + Atlas.Name(to);
    }

    [Serializable]
    public class Report
    {
        public string key, headline, details, reason;
        public int focus, left, right, fallback, attackLoss, defenseLoss, cost, target, before, after;
        public bool won, occupation, field;
    }

    public enum Duty { Farm, Trade, Fortify, Recruit, Drill }
    public class Quote
    {
        public string error, effect;
        public int gold, grain;
        public bool Allowed => string.IsNullOrEmpty(error);
    }

    [Serializable]
    public class ViewState
    {
        public int selected, layer;
        public float east, north = 6.3f, zoom = 1;
        public string focus = "";
    }

    [Serializable]
    public class Balance
    {
        public int foot = 3, horse = 5, bow = 3, range = 3, guard = 25, hold = 2;
        public int fieldLimit = 8, cityLimit = 10, grainPercent = 20;
        public int ground = 1, bridge = 1, shallow = 2, horseShallow = 3;
        public int Food(int troops) => (troops * grainPercent + 99) / 100;
        public int Move(Arm type) => type == Arm.Horse ? horse : type == Arm.Bow ? bow : foot;
        public Balance Copy() => (Balance)MemberwiseClone();

        public void Check()
        {
            Campaign.Require(foot >= 1 && horse >= 1 && bow >= 1 && range >= 2 && range <= 10 &&
                guard >= 0 && guard <= 100 && hold >= 1 && fieldLimit >= hold && cityLimit >= hold &&
                grainPercent >= 1 && grainPercent <= 100 && ground >= 1 && bridge >= 1 && shallow >= 1 &&
                horseShallow >= 1 && Math.Max(ground, bridge) <= Math.Min(foot, Math.Min(horse, bow)),
                "规则配置无效，请核对行动力、移动消耗和回合数");
        }
    }

    [Serializable]
    public partial class Campaign
    {
        public const int Format = 1;
        public int version = Format, config = 1, era, year, month, player, orders, serial, elapsed;
        public string id, outcome;
        public Balance balance = new Balance();
        public ViewState view = new ViewState();
        public List<City> cities = new List<City>();
        public List<Officer> officers = new List<Officer>();
        public List<string> journal = new List<string>();
        public List<string> settled = new List<string>();
        public List<Threat> threats = new List<Threat>();
        public bool closing, continuing;
        public int nextThreat;
        public Expedition army, intercept;
        public Battle battle;
        public Report pending, last;
        public Era Era => Atlas.Eras[era];
        public string Date => year + "年 " + month + "月";
        public bool Free => !closing && army == null && pending == null && battle == null && string.IsNullOrEmpty(outcome);
        public IEnumerable<City> Own => cities.Where(c => c.owner == player);
        public string Faction(int owner) => owner < 0 ? "空城" : Era.factions[owner];
        public City City(int n) => cities.Find(c => c.id == n);
        public IEnumerable<Officer> Here(int n) => officers.Where(o => o.city == n && n != 0);
        public Officer Ready(int n) => Here(n).FirstOrDefault(o => !o.used);
        public int Capital(int owner)
        {
            var chief = officers.FirstOrDefault(o => o.owner == owner && o.city > 0);
            return chief?.city ?? cities.FirstOrDefault(c => c.owner == owner)?.id ?? 0;
        }

        public static Campaign Start(int era, int player, Balance settings = null)
        {
            Require(era >= 0 && era < Atlas.Eras.Length, "不存在的年代");
            var e = Atlas.Eras[era];
            Require(player >= 0 && player < e.factions.Length, "该年代没有此势力");
            var g = new Campaign { era = era, player = player, year = e.year, month = e.month,
                orders = 3, id = Guid.NewGuid().ToString("N"), balance = settings?.Copy() ?? new Balance() };
            g.balance.Check();
            var names = e.roster.Select(s => new Queue<string>(s.Split(' '))).ToArray();
            for (int i = 0; i < Atlas.Sites.Length; i++)
            {
                int n = Atlas.Sites[i].id, owner = e.owners[i];
                var city = new City { id = n, owner = owner, gold = 1200, grain = 4200, farms = 36,
                    commerce = 32, walls = 20, drill = 10, troops = new[] {5200,2800,2600,2200,3400,2400,4300,3800,4800}[i] };
                g.cities.Add(city);
                for (int k = 0; k < 2; k++)
                    g.officers.Add(new Officer { name = names[owner].Dequeue(), city = n, owner = owner });
            }
            if (era == 6) g.City(16).troops = 6200;
            g.view.selected = g.Capital(player);
            g.Record(e.title + " · " + g.Faction(player) + "起于" + Atlas.Name(g.view.selected));
            return g;
        }

        public void Record(string message)
        {
            journal.Insert(0, Date + "  " + message);
            if (journal.Count > 80) journal.RemoveAt(journal.Count - 1);
        }

        public string Intelligence(City c)
        {
            if (c.owner == player) return "驻军 " + c.troops;
            if (!Atlas.Near(c.id).Any(n => City(n).owner == player)) return "兵力未掌握";
            int mid = ((c.troops + 100) / 200) * 200;
            return c.troops == 0 ? "未见守军" : Math.Max(1, mid - 200) + "–" + (mid + 200) + " 兵";
        }

        public List<int[]> Routes(int start, int end)
            => Atlas.Routes(start, end, n => City(n).owner == City(start).owner);

        public string Blocker(int start, int end)
        {
            if (Routes(start, end).Count != 0) return "";
            var route = Atlas.Routes(start, end, _ => true).FirstOrDefault();
            if (route == null) return "未接通道路";
            int obstacle = route.Skip(1).Take(route.Length - 2).FirstOrDefault(n => City(n).owner != player);
            return obstacle == 0 ? "" : "须先控制" + Atlas.Name(obstacle) + "，途中只能经由己城";
        }

        public const string NoOfficer = "本城无可用武将，请从邻城调遣或等下月";
        public static readonly string[] Duties = { "开垦", "通商", "筑城", "募兵", "训练" };
        string CanOrder(City c, Officer officer, int owner)
        {
            if (c == null || c.owner != owner) return "只能从己城发令";
            if (owner == player && !Free) return "请先办完当前军务";
            if (owner == player && orders <= 0) return "本月政令已用完，可结月";
            if (officer == null || officer.city != c.id || officer.owner != owner || officer.used ||
                !officers.Contains(officer)) return NoOfficer;
            return null;
        }

        public Quote Policy(int n, Duty duty, Officer o) => PolicyFor(n, duty, o, player);

        internal Quote PolicyFor(int n, Duty duty, Officer o, int owner)
        {
            var c = City(n);
            var q = new Quote { gold = 200 };
            switch (duty)
            {
                case Duty.Farm: q.effect = "农业 +8    月产粮 +96"; break;
                case Duty.Trade: q.effect = "商业 +8    月收入 +40"; break;
                case Duty.Fortify: q.effect = "城防 +10    城内受击减伤提高"; break;
                case Duty.Recruit: q.gold = 300; q.grain = 400; q.effect = "驻军 +800    月耗粮 +40"; break;
                case Duty.Drill: q.gold = 120; q.grain = 160; q.effect = "训练 +10    提高伤害"; break;
                default: q.error = "未知政令"; return q;
            }
            q.error = CanOrder(c, o, owner);
            if (q.Allowed && c.gold < q.gold) q.error = "本城金不足，下月预计收入 " + c.Income;
            if (q.Allowed && c.grain < q.grain) q.error = "本城缺粮，可先开垦";
            if (q.Allowed && ((duty == Duty.Fortify && c.walls >= 80) || (duty == Duty.Drill && c.drill >= 80)))
                q.error = "已达到上限";
            return q;
        }

        public void Govern(int n, Duty duty, Officer o) => DoPolicy(n, duty, o, player);
        internal void DoPolicy(int n, Duty duty, Officer o, int owner)
        {
            var q = PolicyFor(n, duty, o, owner);
            Require(q.Allowed, q.error);
            var c = City(n);
            c.gold -= q.gold; c.grain -= q.grain; o.used = true;
            if (owner == player) orders--;
            switch (duty)
            {
                case Duty.Farm: c.farms += 8; break;
                case Duty.Trade: c.commerce += 8; break;
                case Duty.Fortify: c.walls += 10; break;
                case Duty.Recruit: c.troops += 800; break;
                case Duty.Drill: c.drill += 10; break;
            }
            if (owner == player) Record(o.name + "在" + c.Name + Duties[(int)duty] + "，" + q.effect);
        }

        public static void Require(bool valid, string error)
        {
            if (!valid) throw new InvalidOperationException(error);
        }

        public Quote March(int[] path, int troops, Officer general) => MarchFor(path, troops, general, player);
        internal Quote MarchFor(int[] path, int troops, Officer general, int owner)
        {
            var q = new Quote { grain = troops > 0 ? balance.Food(troops) : 0 };
            if (path == null || path.Length < 2 || path.Distinct().Count() != path.Length)
            { q.error = "请选择一条不折返的路线"; return q; }
            var c = City(path[0]);
            q.error = CanOrder(c, general, owner);
            if (!q.Allowed) return q;
            for (int i = 1; i < path.Length; i++)
            {
                if (Atlas.Link(path[i - 1], path[i]) == null) { q.error = "路段未启用"; return q; }
                if (i < path.Length - 1 && City(path[i]).owner != owner)
                { q.error = "须先控制" + Atlas.Name(path[i]); return q; }
            }
            q.effect = City(path.Last()).owner == owner ? "调遣" : "出征";
            if (troops < 1 || troops > c.troops) q.error = "可调动 1 至 " + c.troops + " 兵";
            else if (c.grain < q.grain) q.error = "粮食不足，请减兵或先开垦";
            return q;
        }

        Expedition Dispatch(int[] path, int troops, Officer o, int owner)
        {
            var q = MarchFor(path, troops, o, owner);
            Require(q.Allowed, q.error);
            var c = City(path[0]);
            c.troops -= troops; c.grain -= q.grain; o.city = 0; o.used = true;
            if (owner == player) orders--;
            Record(o.name + "领 " + troops + " 兵自" + c.Name + q.effect + "至" + Atlas.Name(path.Last()) + "，耗粮 " + q.grain);
            return new Expedition { number = ++serial, owner = owner, troops = troops, grain = q.grain,
                path = (int[])path.Clone(), general = o.name, drill = c.drill };
        }

        public void Send(int[] path, int troops, Officer o)
        {
            army = Dispatch(path, troops, o, player);
            if (City(army.To).owner == player)
            {
                LandArmy(army, army.To, troops);
                view.selected = army.To; army = null;
                return;
            }
            var threat = threats.Find(t => t.from == army.To && t.to == army.From && Viable(t));
            if (threat != null)
            {
                intercept = Dispatch(new[] { threat.from, threat.to }, threat.troops, Ready(threat.from), threat.owner);
                threats.Remove(threat);
            }
            Arrive();
        }

        void LandArmy(Expedition force, int n, int troops)
        {
            City(n).troops += troops;
            officers.Find(o => o.name == force.general).city = n;
        }

        public void Arrive()
        {
            Require(army != null && battle == null && pending == null, "当前无待处理的行军");
            var target = City(army.To);
            Require(target.owner != army.owner && army.path.Take(army.path.Length - 1).All(n => City(n).owner == army.owner),
                "归属已改变，无法沿原路进军");
            continuing = false;
            view.selected = army.To;
            if (intercept == null && target.troops == 0)
                Prepare(true, "抵城时未见守军");
            else
            {
                try { battle = Battle.Create(this); }
                catch (InvalidOperationException ex)
                {
                    continuing = true;
                    Record("行军暂缓，可重试生成战场。" + ex.Message);
                }
            }
        }

        public void ResumeMarch(bool advance)
        {
            Require(continuing && army != null && battle == null && pending == null, "当前无需整队");
            Require(advance || (intercept == null && army.owner == player), "本场仍须交战");
            if (advance) Arrive();
            else
            {
                LandArmy(army, army.Start, army.troops);
                view.selected = army.Start;
                Record("整队撤回" + Atlas.Name(army.Start));
                army = null; continuing = false;
            }
        }
    }
}
