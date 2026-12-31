using System;
using System.Linq;

namespace Han
{
    public readonly struct Order
    {
        public readonly int unit, pos;
        public readonly MoveKind kind;
        public Order(int unit, MoveKind kind, int pos = -1)
        { this.unit = unit; this.kind = kind; this.pos = pos; }
    }

    public static class Opponent
    {
        // Return one legal action. The turn cursor lives on the units, so reloading between
        // moving and firing does not repeat a move or advance the wrong side.
        public static Order Choose(Battle b)
        {
            Campaign.Require(!b.finished, "本场已结束");
            var own = b.Living(b.attacker).ToList();
            var enemies = b.Living(!b.attacker).ToList();
            var u = own.Where(a => !a.done).OrderByDescending(a => a.moved)
                .ThenByDescending(a => enemies.Any(e => b.InRange(a, a.pos, e.pos))).FirstOrDefault();
            if (u == null) return new Order(-1, MoveKind.Wait);

            var strike = enemies.Select(e => (target: e, preview: b.Preview(u, MoveKind.Strike, e.pos)))
                .Where(x => x.preview.Allowed)
                .OrderByDescending(x => (x.target.pos == b.objective ? 3000 : 0) +
                    (x.preview.hit == x.target.count ? 800 : 0) + x.preview.hit - x.preview.counter)
                .FirstOrDefault();
            if (strike.target != null) return new Order(u.index, MoveKind.Strike, strike.target.pos);
            if (!u.moved)
            {
                var paths = b.Paths(u);
                var goal = new Unit { type = u.type, pos = b.objective };
                var towards = b.Paths(goal, true);
                int best = int.MinValue, chosen = u.pos;
                bool bow = u.type == Arm.Bow;
                for (int pos = 0; pos < Battle.Cells; pos++)
                {
                    if (paths.cost[pos] > b.rules.Move(u.type) || towards.cost[pos] == int.MaxValue) continue;
                    int nearest = enemies.Min(e => Battle.Distance(pos, e.pos));
                    bool canFire = enemies.Any(e => b.InRange(u, pos, e.pos));
                    int score = (canFire ? 160 : 0) - paths.cost[pos];
                    if (b.Threatened(u, pos)) score -= bow ? 29 : 8;
                    if (bow && nearest < 2) score -= 74;
                    if (b.tiles[pos] == Tile.Hill && bow) score += 9;
                    if (b.tiles[pos] == Tile.Forest) score += 4;
                    if (b.tiles[pos] == Tile.Ford) score -= 6;
                    if (b.attacker || b.field)
                    {
                        score -= 13 * towards.cost[pos];
                        if (pos == b.objective) score += b.attacker ? 350 : 35;
                    }
                    else
                    {
                        // Keep the gate until threatened, then protect the inner court.
                        score -= 4 * towards.cost[pos];
                        if (b.tiles[pos] == Tile.Gate && !bow) score += 28;
                        if (b.tiles[pos] == Tile.Court) score += 6;
                        if (pos == b.objective) score += 8;
                        if (b.held > 0) score -= 65 * towards.cost[pos];
                    }
                    score -= Math.Abs(nearest - (bow ? b.rules.range : 1)) * (b.attacker ? 4 : 7);
                    if (score > best) { best = score; chosen = pos; }
                }
                if (chosen != u.pos) return new Order(u.index, MoveKind.Move, chosen);
            }
            return new Order(u.index, u.type == Arm.Foot ? MoveKind.Guard : MoveKind.Wait);
        }

        internal static void Manage(Campaign g)
        {
            // Each rival spends at most one civic order per month, prioritising its frontier.
            foreach (var faction in g.cities.Where(c => c.owner >= 0 && c.owner != g.player).GroupBy(c => c.owner))
            {
                var c = faction.Where(x => g.Ready(x.id) != null)
                    .OrderByDescending(x => Atlas.Near(x.id).Any(n => g.City(n).owner != x.owner))
                    .ThenBy(x => x.troops).FirstOrDefault();
                if (c == null) continue;
                Duty duty = c.FoodBalance < 0 ? Duty.Farm : c.gold < 450 ? Duty.Trade :
                    c.troops < 3600 ? Duty.Recruit : c.drill < 50 ? Duty.Drill : c.walls < 60 ? Duty.Fortify : Duty.Trade;
                var o = g.Ready(c.id);
                if (g.PolicyFor(c.id, duty, o, c.owner).Allowed) g.DoPolicy(c.id, duty, o, c.owner);
            }
        }

        internal static Threat Plan(Campaign g)
        {
            // Telegraph one border raid a month ahead. Avoid forcing an uninterrupted
            // series of defensive battles and leave reserves for exposed enemy towns.
            if (g.elapsed % 2 == 0) return null;
            int best = int.MinValue;
            Threat plan = null;
            foreach (var home in g.Own)
            foreach (int n in Atlas.Near(home.id))
            {
                var c = g.City(n);
                if (c.owner < 0 || c.owner == g.player) continue;
                int fronts = Atlas.Near(n).Count(x => g.City(x).owner != c.owner);
                int amount = Math.Min(c.troops - 600 * fronts, c.troops * 3 / 4) / 100 * 100;
                if (amount < 1200 || !g.MarchFor(new[] { n, home.id }, amount, g.Ready(n), c.owner).Allowed) continue;
                var road = Atlas.Link(n, home.id);
                int score = amount - home.troops - home.walls * 8 - (road.land == Land.Pass ? 400 : 0);
                if (score <= best || (score < -2000 && g.elapsed % 4 != 3)) continue;
                best = score;
                plan = new Threat { from = n, to = home.id, owner = c.owner, troops = amount };
            }
            return plan;
        }
    }

    public partial class Campaign
    {
        public Order EnemyStep()
        {
            Require(battle != null && !battle.finished && !battle.HumanTurn, "当前不是敌方回合");
            var action = Opponent.Choose(battle);
            if (action.unit < 0) battle.EndSide();
            else battle.Act(battle.units[action.unit], action.kind, action.pos);
            CheckBattle();
            return action;
        }

        public bool Viable(Threat t) => t != null && t.owner >= 0 && t.owner != player && City(t.from)?.owner == t.owner &&
            City(t.to)?.owner == player && MarchFor(new[] { t.from, t.to }, t.troops, Ready(t.from), t.owner).Allowed;

        public void EndMonth()
        {
            Require(Free, "请先处理当前军务");
            closing = true; nextThreat = 0;
            ContinueMonth();
        }

        void ContinueMonth()
        {
            while (nextThreat < threats.Count)
            {
                var t = threats[nextThreat++];
                if (!Viable(t)) { Record(Atlas.Name(t.from) + "的来袭军情已解除"); continue; }
                army = Dispatch(new[] { t.from, t.to }, t.troops, Ready(t.from), t.owner);
                Arrive();
                return;
            }
            Opponent.Manage(this);
            foreach (var c in cities.Where(c => c.owner >= 0))
            {
                c.gold += c.Income;
                c.grain = Math.Max(0, c.grain + c.FoodBalance);
            }
            foreach (var o in officers) o.used = false;
            if (++month > 12) { month = 1; year++; }
            elapsed++; orders = 3; closing = false;
            nextThreat = 0; threats.Clear();
            Record("本月可发 3 令，辖城 " + Own.Count() + "，驻军 " + Own.Sum(x => x.troops));
            var raid = Opponent.Plan(this);
            if (raid != null) { threats.Add(raid); Record("斥候报 · " + raid.Description); }
        }
    }
}
