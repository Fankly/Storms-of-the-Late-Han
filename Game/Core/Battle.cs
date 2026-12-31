using System;
using System.Collections.Generic;
using System.Linq;

namespace Han
{
    public enum Tile { Grass, Road, Forest, Hill, Water, Bridge, Ford, Rock, Wall, Gate, Court }
    public enum Arm { Foot, Horse, Bow }
    public enum MoveKind { Move, Strike, Guard, Wait }

    [Serializable]
    public class Unit
    {
        public int index, pos, count, initial, drill;
        public Arm type;
        public bool attack, moved, done, guard;
        public string officer;
        public string Label => type == Arm.Foot ? "步兵" : type == Arm.Horse ? "骑兵" : "弓兵";
        public string State => count == 0 ? "溃散" : guard ? "固守" : done ? "已行动" : moved ? "已移动" : "待令";
    }

    public class PathMap
    {
        public int[] cost, previous;
        public List<int> Path(int target)
        {
            var steps = new List<int>();
            if (cost[target] == int.MaxValue) return steps;
            for (int p = target; p != -1; p = previous[p]) steps.Add(p);
            steps.Reverse();
            return steps;
        }
    }

    public class ActionPreview
    {
        public string error;
        public int hit, counter, cost;
        public List<int> steps;
        public bool Allowed => string.IsNullOrEmpty(error);
    }

    [Serializable]
    public class Battle
    {
        public const int Size = 11, Cells = Size * Size;
        public static readonly string[] Names = { "平地","道路","林地","坡地","深水","木桥","浅滩","山岩","城墙","城门","内城" };
        public static int P(int x, int y) => y * Size + x;
        public static int X(int p) => p % Size;
        public static int Y(int p) => p / Size;
        public static int Distance(int a, int b) => Math.Abs(X(a) - X(b)) + Math.Abs(Y(a) - Y(b));
        public static IEnumerable<int> Around(int p)
        {
            if (X(p) > 0) yield return p - 1;
            if (X(p) < Size - 1) yield return p + 1;
            if (Y(p) > 0) yield return p - Size;
            if (Y(p) < Size - 1) yield return p + Size;
        }
        public int number, road, side, round = 1, limit, objective, held, holder = -1, walls, seed;
        public float east, north;
        public bool field, humanAttacks, attacker = true, finished, victory;
        public string reason, place;
        public Tile[] tiles = new Tile[Cells];
        public List<Unit> units = new List<Unit>();
        public List<string> log = new List<string>();
        public Balance rules;
        public bool HumanTurn => !finished && humanAttacks == attacker;
        public int Strength(bool attacks) => units.Where(u => u.attack == attacks).Sum(u => u.count);
        public Unit At(int pos) => units.Find(u => u.count > 0 && u.pos == pos);
        public IEnumerable<Unit> Living(bool attacks) => units.Where(u => u.attack == attacks && u.count > 0);

        public static Battle Create(Campaign g)
        {
            var a = g.army;
            var c = g.City(a.To);
            bool field = g.intercept != null;
            var r = a.Last;
            var s = Atlas.At(a.From); var t = Atlas.At(a.To);
            float progress = field ? r.Progress(a.From) : 1;
            int seed = (a.To * 37 + g.year * 17 + g.month * 7 + (field ? r.id : 0));
            var b = new Battle
            {
                number = g.serial + 1, side = r.Side(a.From), road = r.id, rules = g.balance.Copy(),
                field = field, walls = field ? 0 : c.walls, seed = seed,
                place = field ? r.feature : c.Name,
                east = s.x + (t.x - s.x) * progress, north = s.north + (t.north - s.north) * progress,
                limit = field ? g.balance.fieldLimit : g.balance.cityLimit, humanAttacks = a.owner == g.player
            };
            bool ping = !field && a.To == 2;
            b.Layout(r.land, ping);
            int def = field ? g.intercept.troops : c.troops;
            string officer = field ? g.intercept.general : g.Here(c.id).FirstOrDefault()?.name ?? "守将";
            b.Deploy(true, a.troops, a.drill, a.general, ping);
            b.Deploy(false, def, field ? g.intercept.drill : c.drill, officer, ping);
            b.CheckLayout();
            b.Log(r.feature + " · 攻军从" + r.Approach(a.From) + "入场");
            g.serial++;
            return b;
        }

        // Local (across, depth) coordinates. The world camera always points north.
        int Orient(int x, int y)
        {
            if (side == 0) return P(10 - x, 10 - y);
            if (side == 1) return P(10 - y, x);
            if (side == 3) return P(y, 10 - x);
            return P(x, y);
        }

        void Layout(Land land, bool ping)
        {
            var rng = new Random(seed);
            for (int i = 0; i < Cells; i++)
            {
                int v = rng.Next(100);
                tiles[i] = v < 10 ? Tile.Forest : v < 16 ? Tile.Hill : Tile.Grass;
            }
            int mid = ping ? 7 : 5;
            for (int i = 0; i < Size; i++)
            {
                if (ping) tiles[P(i, 7)] = Tile.Road;
                tiles[ping ? P(mid, i) : Orient(mid, i)] = Tile.Road;
            }
            if (ping || land == Land.River || land == Land.Bank)
            {
                int y0 = field ? 4 : 2;
                for (int y = y0; y <= y0 + 1; y++)
                for (int x = 0; x < Size; x++)
                {
                    if (land == Land.Bank && !ping) { tiles[Orient(y - y0, x)] = Tile.Water; continue; }
                    tiles[ping ? P(x, y) : Orient(x, y)] =
                        x == mid ? Tile.Bridge : x == mid - 2 ? Tile.Ford : Tile.Water;
                }
                if (ping)
                    for (int x = 5; x <= 7; x++) { tiles[P(x, 1)] = Tile.Road; tiles[P(x, 4)] = Tile.Road; }
            }
            if (land == Land.Pass)
            {
                for (int y = 2; y <= (field ? 7 : 4); y++)
                for (int x = 0; x < Size; x++)
                {
                    int w = Math.Abs(x - mid);
                    if (w > 0) tiles[Orient(x, y)] = w == 1 && y != (field ? 5 : 3) ? Tile.Hill : Tile.Rock;
                }
                tiles[Orient(5, field ? 5 : 3)] = Tile.Gate;
            }
            objective = field ? Orient(5, 5) : ping ? P(7, 7) : Orient(5, 7);
            if (field) return;
            for (int y = 5; y <= 9; y++)
            for (int x = mid - 2; x <= mid + 2; x++)
            {
                bool perimeter = y == 5 || y == 9 || Math.Abs(x - mid) == 2;
                bool gate = (y == 5 && x == mid) || (y == 7 && x == mid - 2);
                tiles[ping ? P(x, y) : Orient(x, y)] = gate ? Tile.Gate : perimeter ? Tile.Wall : Tile.Court;
            }
        }

        void Deploy(bool attacks, int troops, int drill, string name, bool ping)
        {
            bool southWatch = seed % 2 == 0;
            int[] positions;
            if (attacks)
                positions = ping ? (side == 2 ? new[] { P(7,1),P(5,1),P(7,0) } : new[] { P(1,7),P(1,5),P(0,7) })
                    : new[] { Orient(5,1), Orient(3,1), Orient(5,0) };
            else if (ping)
                positions = southWatch ? new[] { P(7,4),P(7,6) } : new[] { P(5,7),P(7,7) };
            else if (field)
                positions = new[] { Orient(5,9),Orient(7,9),Orient(5,10) };
            else
                positions = new[] { Orient(5,5),Orient(4,7),Orient(5,7) };

            int count = Math.Min(positions.Length, troops);
            for (int i = 0; i < count; i++)
            {
                int number = troops / count + (i < troops % count ? 1 : 0);
                units.Add(new Unit { index = units.Count, attack = attacks, count = number, initial = number,
                    type = i == 0 ? Arm.Foot : i == count - 1 ? Arm.Bow : Arm.Horse,
                    drill = drill, pos = positions[i], officer = name });
            }
        }

        public void CheckLayout()
        {
            Campaign.Require(units.Select(u => u.pos).Distinct().Count() == units.Count, "部署重叠");
            foreach (var u in units)
                Campaign.Require(Cost(u.type, u.pos) > 0 && Paths(u, true).cost[objective] < int.MaxValue,
                    "部队无法抵达目标");
        }

        public int Cost(Arm type, int p)
        {
            switch (tiles[p])
            {
                case Tile.Water: case Tile.Wall: case Tile.Rock: return 0;
                case Tile.Ford: return type == Arm.Horse ? rules.horseShallow : rules.shallow;
                case Tile.Forest: case Tile.Hill: return type == Arm.Horse ? 3 : 2;
                case Tile.Bridge: return rules.bridge;
                default: return rules.ground;
            }
        }

        public PathMap Paths(Unit unit, bool ignoreUnits = false)
        {
            var map = new PathMap { cost = Enumerable.Repeat(int.MaxValue, Cells).ToArray(),
                previous = Enumerable.Repeat(-1, Cells).ToArray() };
            var queue = new Queue<int>();
            queue.Enqueue(unit.pos); map.cost[unit.pos] = 0;
            while (queue.Count > 0)
            {
                int p = queue.Dequeue();
                foreach (int n in Around(p))
                {
                    int cost = Cost(unit.type, n);
                    if (cost == 0 || cost > rules.Move(unit.type) || (!ignoreUnits && At(n) != null)) continue;
                    int value = map.cost[p] + cost;
                    if (map.cost[n] <= value) continue;
                    map.cost[n] = value; map.previous[n] = p;
                    queue.Enqueue(n);
                }
            }
            return map;
        }

        public bool InRange(Unit u, int from, int to, Unit displaced = null)
        {
            int d = Distance(from, to);
            if (u.type != Arm.Bow) return d == 1;
            if (d < 2 || d > rules.range) return false;
            if (Living(!u.attack).Any(e => e != displaced && Distance(e.pos, from) == 1)) return false;
            int dx = X(to) - X(from), dy = Y(to) - Y(from);
            int steps = Math.Max(Math.Abs(dx), Math.Abs(dy));
            for (int i = 1; i < steps; i++)
            {
                int p = P((int)Math.Round(X(from) + dx * i / (double)steps),
                          (int)Math.Round(Y(from) + dy * i / (double)steps));
                if (tiles[p] == Tile.Wall || tiles[p] == Tile.Rock) return false;
            }
            return true;
        }
        public bool Threatened(Unit u, int pos) => Living(!u.attack).Any(e => InRange(e, e.pos, pos, u));
        public int Guarded(int hit, bool guard) => guard ? (hit * (100 - rules.guard) + 50) / 100 : hit;
        int Loss(Unit src, Unit dst, int strength, bool counter)
        {
            int power = src.type == Arm.Horse ? 41 : src.type == Arm.Bow ? 37 : 33;
            if (src.type == Arm.Foot && dst.type == Arm.Horse) power += 10;
            if (src.type == Arm.Horse && dst.type == Arm.Bow) power += 15;
            if (tiles[src.pos] == Tile.Hill) power += 6;
            if (tiles[dst.pos] == Tile.Forest) power -= 5;
            if (tiles[dst.pos] == Tile.Ford) power += 8;
            if (!dst.attack && (tiles[dst.pos] == Tile.Court || tiles[dst.pos] == Tile.Gate)) power -= walls / 6;
            int raw = (strength * (power + src.drill / 5) / 100 + 60) / (counter ? 2 : 1);
            return Math.Min(dst.count, Math.Max(1, Guarded(raw, dst.guard)));
        }

        public ActionPreview Preview(Unit u, MoveKind kind, int pos = -1)
        {
            var p = new ActionPreview();
            if (finished || u == null || !units.Contains(u) || u.attack != attacker || u.count == 0 || u.done)
                p.error = "该队当前不能行动";
            else if (kind == MoveKind.Move)
            {
                if (u.moved) p.error = "本回合已经移动，可攻击、固守或待命";
                else if (pos < 0 || pos >= Cells || Cost(u.type, pos) == 0) p.error = "地形阻断";
                else if (At(pos) != null) p.error = "该格已有部队";
                else
                {
                    var map = Paths(u); p.cost = map.cost[pos]; p.steps = map.Path(pos);
                    if (p.cost == int.MaxValue) p.error = "通路被阻断";
                    else if (p.cost > rules.Move(u.type)) p.error = "需要 " + p.cost + " 点，超出移动力";
                }
            }
            else if (kind == MoveKind.Strike)
            {
                var target = At(pos);
                if (target == null || target.attack == attacker) p.error = "请选择敌军";
                else if (!InRange(u, u.pos, pos)) p.error = u.type == Arm.Bow
                    ? "须距敌 2–" + rules.range + " 格，避开贴身敌军及遮挡" : "请先接近到相邻格";
                else
                {
                    p.hit = Loss(u, target, u.count, false);
                    if (target.count > p.hit && InRange(target, pos, u.pos))
                        p.counter = Loss(target, u, target.count - p.hit, true);
                }
            }
            else if (kind == MoveKind.Guard && u.type != Arm.Foot) p.error = "只有步兵可以固守";
            else if (kind != MoveKind.Wait && kind != MoveKind.Guard) p.error = "未知行动";
            return p;
        }

        public void Act(Unit u, MoveKind kind, int pos = -1)
        {
            var p = Preview(u, kind, pos);
            Campaign.Require(p.Allowed, p.error);
            string title = (u.attack == humanAttacks ? "我" : "敌") + u.Label;
            if (kind == MoveKind.Move)
            {
                u.moved = true; u.pos = pos;
                Log(title + "移至" + Names[(int)tiles[pos]] + "，耗 " + p.cost + " 点");
            }
            else
            {
                u.done = true;
                if (kind == MoveKind.Strike)
                {
                    var target = At(pos);
                    target.count -= p.hit; u.count -= p.counter;
                    Log(title + "击" + target.Label + " −" + p.hit + (target.guard ? "（固守）" : "") +
                        (p.counter > 0 ? "  反击 −" + p.counter : ""));
                    target.guard = false;
                    if (p.counter > 0) u.guard = false;
                }
                else
                {
                    u.guard = kind == MoveKind.Guard;
                    Log(title + (u.guard ? "固守" : "待命"));
                }
            }
            if (holder >= 0 && (units[holder].pos != objective || units[holder].count == 0))
            { holder = -1; held = 0; }
            if (Strength(true) == 0 || Strength(false) == 0) End(Strength(true) > 0, "敌对部队已被击溃");
        }

        public void EndSide()
        {
            Campaign.Require(!finished, "本场已经结束");
            if (attacker)
            {
                var u = At(objective);
                if (u != null && u.attack)
                {
                    held = holder == u.index ? held + 1 : 1; holder = u.index;
                    if (held >= rules.hold) { End(true, "连续控制要地"); return; }
                }
                else { holder = -1; held = 0; }
            }
            else if (round >= limit) { End(false, "守军坚持至时限"); return; }
            else round++;
            attacker = !attacker;
            foreach (var u in Living(attacker)) u.moved = u.done = u.guard = false;
            Log((attacker == humanAttacks ? "我军" : "敌军") + "行动");
        }

        public void End(bool won, string cause)
        {
            Campaign.Require(!finished, "已经结束");
            finished = true; victory = won; reason = cause;
        }
        void Log(string message)
        {
            log.Insert(0, "第" + round + "轮  " + message);
            if (log.Count > 48) log.RemoveAt(log.Count - 1);
        }
    }
}
