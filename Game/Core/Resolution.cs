using System;
using System.Linq;

namespace Han
{
    public partial class Campaign
    {
        // Attackers can trace their paid route back. Defenders need a friendly exit.
        public int RetreatTo(bool attacks)
        {
            if (army == null) return 0;
            if (attacks) return City(army.From).owner == army.owner ? army.From : 0;
            if (intercept != null) return intercept.Start;
            int owner = City(army.To).owner;
            return Atlas.Near(army.To).Where(n => City(n).owner == owner)
                .OrderByDescending(n => City(n).walls).ThenBy(n => n).FirstOrDefault();
        }

        public string Connected(int n, int owner) => string.Join("、", Atlas.Near(n)
            .Where(x => City(x).owner == owner).Select(x => Atlas.Link(n, x).Code + " " + Atlas.Name(x)));

        public void Play(int index, MoveKind kind, int pos = -1)
        {
            Require(battle != null && battle.HumanTurn, "请等待敌军行动结束");
            Require(index >= 0 && index < battle.units.Count, "请选择一队");
            battle.Act(battle.units[index], kind, pos);
            CheckBattle();
        }

        public void EndTurn()
        {
            Require(battle != null && battle.HumanTurn, "请等待敌军行动结束");
            battle.EndSide();
            CheckBattle();
        }

        public void Withdraw()
        {
            Require(battle != null && battle.HumanTurn, "当前不能撤军");
            Require(RetreatTo(battle.humanAttacks) > 0, "没有相邻己城，无法撤离");
            battle.End(!battle.humanAttacks, battle.humanAttacks ? "我军主动撤回" : "我军放弃守城");
            CheckBattle();
        }

        public void CheckBattle()
        {
            if (battle != null && battle.finished && pending == null)
                Prepare(battle.victory, battle.reason);
        }

        internal string ResultKey => id + (battle == null ? "/march/" + army.number : "/battle/" + battle.number);

        // Reports never change stocks. Only Settle transfers the expedition to a garrison.
        void Prepare(bool attackWins, string reason)
        {
            var c = City(army.To);
            bool field = intercept != null;
            bool humanAttacks = army.owner == player;
            int left = battle?.Strength(true) ?? army.troops;
            int right = battle?.Strength(false) ?? 0;
            int safety = RetreatTo(false);
            bool capture = attackWins && !field;
            int focus = field || !attackWins ? army.From : c.id;
            if (!humanAttacks) focus = capture && safety > 0 ? safety : c.id;
            var r = new Report
            {
                key = ResultKey, left = left, right = right, won = attackWins == humanAttacks,
                before = c.owner, after = capture ? army.owner : c.owner, target = c.id,
                attackLoss = army.troops - left, defenseLoss = (intercept?.troops ?? c.troops) - right,
                cost = humanAttacks ? army.grain : 0, fallback = safety, focus = focus,
                field = field, occupation = battle == null, reason = reason
            };
            r.headline = field ? (r.won ? "突破拦截" : "遇阻撤回") :
                capture ? (r.won ? (r.occupation ? "进驻" : "攻取") : "失守 · ") + c.Name :
                (r.won ? "守住" + c.Name : "撤回" + Atlas.Name(army.From));
            string dest = capture ? c.Name : Atlas.Name(army.From);
            string defender = !capture ? "留驻" + c.Name : safety > 0 ? "退至" + Atlas.Name(safety) : "无路可退，余部被俘";
            r.details = field ? (attackWins ? "可继续向" + c.Name + "进军或整队回城" : army.general + "撤至" + dest) +
                "。沿途城属不变。" : army.general + "率余部 " + left + " 人" + (attackWins ? "进驻" : "返回") + dest +
                "。守军" + defender + "。";
            if (!field && r.after == player)
            {
                string links = Connected(c.id, player);
                if (links.Length > 0) r.details += "\n可调遣至 " + links;
            }
            pending = r;
        }

        public bool Settle(string key)
        {
            if (settled.Contains(key)) return false;
            Require(pending != null && key == pending.key && key == ResultKey, "战报不属于当前军务");
            var r = pending;
            var c = City(army.To);
            bool attackWins = r.after == army.owner || (r.field && r.won);
            if (r.field)
            {
                LandArmy(intercept, intercept.Start, r.right);
                intercept = null;
                if (attackWins)
                {
                    army.troops = r.left;
                    continuing = true;
                }
                else LandArmy(army, army.From, r.left);
            }
            else if (attackWins)
            {
                if (r.fallback > 0) City(r.fallback).troops += r.right;
                foreach (var officer in Here(c.id).ToArray())
                {
                    officer.city = r.fallback;
                    officer.used = true;
                }
                c.owner = army.owner;
                c.troops = 0;
                c.drill = army.drill;
                LandArmy(army, c.id, r.left);
            }
            else
            {
                c.troops = r.right;
                LandArmy(army, army.From, r.left);
            }
            settled.Add(key);
            Record(r.headline + " · " + r.reason + "，攻方损失 " + r.attackLoss + "，守方损失 " + r.defenseLoss);
            last = r; pending = null; battle = null;
            if (!continuing) army = null;
            view.selected = r.focus;
            if (cities.All(x => x.owner == player)) outcome = "天下一统";
            else if (!Own.Any()) outcome = "势力覆灭";
            if (!string.IsNullOrEmpty(outcome)) { closing = false; threats.Clear(); nextThreat = 0; }
            if (closing) ContinueMonth();
            return true;
        }
    }
}
