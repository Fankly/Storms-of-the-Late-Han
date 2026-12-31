using System;
using System.Linq;

namespace Han
{
    public partial class Campaign
    {
        public void Validate()
        {
            Require(version == Format && config == 1, "存档版本不兼容");
            Require(Guid.TryParseExact(id, "N", out _) && era >= 0 && era < Atlas.Eras.Length, "存档标识或年代无效");
            bool FactionExists(int f) => f >= 0 && f < Era.factions.Length;
            Require(FactionExists(player) && month >= 1 && month <= 12 && elapsed >= 0 &&
                (year - Era.year) * 12 + month - Era.month == elapsed, "存档年月或势力无效");
            Require(orders >= 0 && orders <= 3 && serial >= 0 && balance != null, "政令或配置无效");
            balance.Check();
            Require(cities != null && cities.Count == Atlas.Sites.Length && cities.All(c => c != null &&
                Atlas.At(c.id) != null && (c.owner == -1 || FactionExists(c.owner)) && c.gold >= 0 && c.grain >= 0 &&
                c.troops >= 0 && c.farms >= 0 && c.commerce >= 0 && c.drill >= 0 && c.walls >= 0) &&
                cities.Select(c => c.id).Distinct().Count() == cities.Count, "城池、归属或库存无效");
            Require(officers != null && officers.All(o => o != null && !string.IsNullOrEmpty(o.name) && FactionExists(o.owner) &&
                (o.city == 0 || City(o.city)?.owner == o.owner)) && officers.Select(o => o.name).Distinct().Count() == officers.Count,
                "武将去向无效");
            Require(view != null && City(view.selected) != null && view.layer >= 0 && view.layer <= 2 && view.zoom > 0 &&
                view.zoom < 10 && Math.Abs(view.east) < 100 && Math.Abs(view.north) < 100, "镜头或选择对象无效");
            Require(settled != null && settled.Distinct().Count() == settled.Count && settled.All(k => k != null && k.StartsWith(id + "/")) &&
                (last == null || settled.Contains(last.key)) && journal != null, "战报记录无效");
            Require(threats != null && threats.All(t => t != null && FactionExists(t.owner) && t.owner != player &&
                t.troops > 0 && Atlas.Link(t.from, t.to) != null) && nextThreat >= 0 && nextThreat <= threats.Count &&
                (closing ? army != null : nextThreat == 0), "月结进度无效");
            if (army == null)
            {
                Require(intercept == null && battle == null && !continuing && pending == null, "缺少行军记录");
                return;
            }
            void CheckArmy(Expedition a)
            {
                Require(a.number > 0 && a.number <= serial && a.troops > 0 && a.grain >= 0 && a.path != null && a.path.Length > 1 &&
                    a.path.Distinct().Count() == a.path.Length && officers.Any(o => o.name == a.general && o.owner == a.owner && o.city == 0 && o.used),
                    "出征军团无效");
                for (int i = 1; i < a.path.Length; i++)
                    Require(City(a.path[i - 1])?.owner == a.owner && Atlas.Link(a.path[i - 1], a.path[i]) != null, "行军路段无效");
            }
            CheckArmy(army);
            Require(City(army.To).owner != army.owner && (closing ? City(army.To).owner == player : army.owner == player), "出征城属矛盾");
            if (intercept != null)
            {
                CheckArmy(intercept);
                Require(!closing && intercept.Start == army.To && intercept.To == army.From, "遭遇路段无效");
            }
            Require(continuing ? battle == null && pending == null : battle != null || pending != null, "军务阶段无效");
            if (battle != null)
            {
                var b = battle;
                Require(b.number == serial && b.humanAttacks == (army.owner == player) && b.field == (intercept != null) &&
                    b.road == army.Last.id && b.side == army.Last.Side(army.From) && b.finished == (pending != null) &&
                    b.round > 0 && b.round <= b.limit && b.rules != null && b.log != null && !string.IsNullOrEmpty(b.place), "战场进度无效");
                b.rules.Check();
                Require(b.objective >= 0 && b.objective < Battle.Cells && b.tiles != null && b.tiles.Length == Battle.Cells &&
                    b.tiles.All(t => (int)t >= 0 && (int)t < Battle.Names.Length) && b.Cost(Arm.Foot,b.objective) > 0, "战场地形无效");
                Require(b.units != null && b.units.Count >= 2 && b.units.Count <= 6 && b.units.All(u => u != null &&
                    u.index >= 0 && u.index < b.units.Count && b.units[u.index] == u && u.pos >= 0 && u.pos < Battle.Cells &&
                    u.count >= 0 && u.count <= u.initial && u.initial > 0 && (int)u.type >= 0 && (int)u.type <= 2 && b.Cost(u.type,u.pos) > 0) &&
                    b.units.Where(u => u.count > 0).GroupBy(u => u.pos).All(group => group.Count() == 1) &&
                    b.units.Where(u => u.attack).Sum(u => u.initial) == army.troops &&
                    b.units.Where(u => !u.attack).Sum(u => u.initial) == (intercept?.troops ?? City(army.To).troops), "战斗单位无效");
                Require(b.held == 0 ? b.holder == -1 : b.holder >= 0 && b.holder < b.units.Count &&
                    b.At(b.objective) == b.units[b.holder] && b.units[b.holder].attack, "占据进度无效");
            }
            if (pending != null)
            {
                var r = pending;
                Require(r.key == ResultKey && !settled.Contains(r.key) && City(r.focus) != null && r.target == army.To &&
                    r.field == (intercept != null) && r.occupation == (battle == null) && r.before == City(r.target).owner &&
                    r.left == (battle?.Strength(true) ?? army.troops) && r.right == (battle?.Strength(false) ?? 0) &&
                    r.after == (intercept == null && (battle == null || battle.victory) ? army.owner : r.before) &&
                    r.fallback == RetreatTo(false) && (battle != null || City(army.To).troops == 0), "待确认战报与行军不符");
            }
        }
    }
}
