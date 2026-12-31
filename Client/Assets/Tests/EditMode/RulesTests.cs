using System;
using System.IO;
using System.Linq;
using NUnit.Framework;

namespace Han.Tests
{
    public class RulesTests
    {
        string folder;
        Session session;
        [SetUp] public void SetUp()
        {
            folder = Path.Combine(Path.GetTempPath(), "han-" + Guid.NewGuid().ToString("N"));
            session = new Session(Path.Combine(folder, "auto.json"));
        }
        [TearDown] public void TearDown() { if (Directory.Exists(folder)) Directory.Delete(folder, true); }

        [Test] public void SharedGeographyAndEveryOpening()
        {
            Assert.AreEqual(9, Atlas.Sites.Length);
            Assert.AreEqual(9, Atlas.Roads.Length);
            Assert.AreEqual(9, Atlas.Roads.Select(r => r.id).Distinct().Count());
            foreach (var s in Atlas.Sites.Skip(1))
            {
                Assert.IsNotEmpty(Atlas.Routes(1, s.id, n => n != 2));
                foreach (var n in Atlas.Near(s.id)) Assert.Contains(s.id, Atlas.Near(n).ToList());
            }
            CollectionAssert.AreEqual(new[] { 18401, 18912, 19609, 20110, 20811, 21907, 23409 },
                Atlas.Eras.Select(e => e.year * 100 + e.month));
            for (int era = 0; era < Atlas.Eras.Length; era++)
            for (int owner = 0; owner < Atlas.Eras[era].factions.Length; owner++)
            {
                var c = Campaign.Start(era, owner);
                session.Begin(c);
                session.Load();
                Assert.AreEqual(c.id, session.Game.id);
                Assert.IsTrue(c.Own.Any(x => c.Policy(x.id, Duty.Farm, c.Ready(x.id)).Allowed));
            }
        }

        [Test] public void PreviewDoesNotPayAndCannotCrossEnemy()
        {
            var g = Campaign.Start(0, 0);
            var q = g.March(new[] { 1, 3 }, 3000, g.Ready(1));
            Assert.AreEqual("出征", q.effect); Assert.AreEqual(600, q.grain);
            Assert.AreEqual(400, g.March(new[] { 1, 3 }, 2000, g.Ready(1)).grain);
            Assert.IsEmpty(g.Routes(1, 2));
            StringAssert.Contains("邺县", g.Blocker(1, 2));
            Assert.Throws<InvalidOperationException>(() => g.Send(new[] { 1, 3, 2 }, 3000, g.Ready(1)));
            Assert.AreEqual(4200, g.City(1).grain); Assert.AreEqual(5200, g.City(1).troops); Assert.AreEqual(3, g.orders);
            var wei = Campaign.Start(6, 1);
            Assert.AreEqual("调遣", wei.March(new[] { 1, 3 }, 3000, wei.Ready(1)).effect);
            var o = wei.Ready(1);
            wei.Send(new[] { 1, 3, 2 }, 3000, o);
            Assert.AreEqual(2, o.city); Assert.AreEqual(5200, wei.City(2).troops); Assert.IsTrue(o.used);
            Assert.IsFalse(wei.Policy(2, Duty.Drill, o).Allowed);
        }

        [Test] public void PoliciesAndDecemberRollover()
        {
            var g = Campaign.Start(1, 0);
            var c = g.Own.First(); var o = g.Ready(c.id);
            g.Govern(c.id, Duty.Fortify, o);
            Assert.AreEqual(1000, c.gold); Assert.AreEqual(30, c.walls);
            Assert.Throws<InvalidOperationException>(() => g.Govern(c.id, Duty.Trade, o));
            g.EndMonth();
            Assert.AreEqual(190, g.year); Assert.AreEqual(1,g.month); Assert.AreEqual(30, c.walls);
            Assert.AreEqual(3, g.orders); Assert.IsFalse(o.used); Assert.AreEqual(1160, c.gold);
        }

        static Campaign Front(int start, int month = 1)
        {
            var g = Campaign.Start(0, 2);
            if (month == 2) g.EndMonth();
            foreach (var o in g.Here(3)) o.owner = g.player;
            g.City(3).owner = g.player;
            g.City(start).troops = 5200; g.City(start).grain = 4200;
            g.threats.Clear();
            return g;
        }
        [TestCase(1)] [TestCase(2)]
        public void SameCitySameRiverDifferentApproach(int month)
        {
            var west = Front(3, month); var south = Front(14, month);
            west.Send(new[] { 3, 2 }, 3000, west.Ready(3));
            south.Send(new[] { 14, 2 }, 3000, south.Ready(14));
            var w = west.battle; var s = south.battle;
            Assert.AreEqual(3, w.side); Assert.AreEqual(2, s.side);
            CollectionAssert.AreEqual(w.tiles, s.tiles);
            CollectionAssert.AreEqual(w.Living(false).Select(u => u.pos), s.Living(false).Select(u => u.pos));
            Assert.AreEqual(Tile.Bridge, s.tiles[Battle.P(7, 2)]);
            Assert.AreEqual(Tile.Water, s.tiles[Battle.P(6, 3)]);
            Assert.AreEqual(2, s.Cost(Arm.Foot, Battle.P(5, 2)));
            Assert.AreEqual(3, s.Cost(Arm.Horse, Battle.P(5, 2)));
            Assert.IsFalse(s.Preview(s.units[0], MoveKind.Move, Battle.P(6, 2)).Allowed);
            Assert.AreEqual(5, s.Paths(s.units[0], true).cost[Battle.P(7, 6)]);
            Assert.IsFalse(w.Paths(w.units[0], true).Path(w.objective).Any(p => w.tiles[p] == Tile.Bridge));
            s.units[1].pos = Battle.P(7, 2);
            Assert.IsFalse(s.Preview(s.units[0], MoveKind.Move, Battle.P(7, 3)).Allowed);
        }
        [TestCase(true)] [TestCase(false)]
        public void SettlementExactlyOnceAcrossReload(bool won)
        {
            var g = Front(3); g.Send(new[] { 3, 2 }, 3000, g.Ready(3));
            g.battle.units[0].count -= 800;
            if (won) { g.battle.End(true, "控制内城"); g.CheckBattle(); }
            else g.Withdraw();
            string key = g.pending.key;
            Assert.AreEqual(1, g.City(2).owner);
            session.Begin(g); session.Load();
            session.Apply(x => Assert.IsTrue(x.Settle(key)));
            session.Load(); var c = session.Game;
            Assert.IsFalse(c.Settle(key)); Assert.AreEqual(3600, c.City(3).grain);
            Assert.AreEqual(won ? 2200 : 4400, c.City(3).troops);
            if (won) { Assert.AreEqual(2200, c.City(2).troops); Assert.AreEqual(g.player, c.City(2).owner); }
            Assert.AreEqual(1, c.settled.Count); Assert.IsTrue(c.Free);
        }
        [Test] public void UndefendedCityHasDistinctReceipt()
        {
            var g = Front(3); g.City(2).troops = 0; g.Send(new[] { 3, 2 }, 3000, g.Ready(3));
            Assert.IsNull(g.battle); Assert.IsTrue(g.pending.occupation); Assert.AreEqual(1, g.City(2).owner);
            session.Begin(g); session.Load(); g = session.Game;
            var key = g.pending.key; Assert.IsTrue(g.Settle(key)); Assert.IsFalse(g.Settle(key));
            Assert.AreEqual(3000, g.City(2).troops); Assert.AreEqual(3600, g.City(3).grain);
        }
        [Test] public void FieldVictoryDoesNotAlsoCaptureCityOrChargeTwice()
        {
            var g = Front(14);
            g.threats.Add(new Threat { from = 2, to = 14, owner = 1, troops = 2200 });
            g.Send(new[] { 14, 2 }, 3000, g.Ready(14));
            Assert.IsTrue(g.battle.field); Assert.AreNotEqual(Atlas.At(2).north, g.battle.north);
            foreach (var u in g.battle.Living(false).ToList()) u.count = 0;
            g.battle.End(true, "击溃"); g.CheckBattle(); var key = g.pending.key; g.Settle(key);
            Assert.IsTrue(g.continuing); Assert.AreEqual(1, g.City(2).owner);
            session.Begin(g); session.Load(); g = session.Game;
            g.ResumeMarch(true); Assert.IsTrue(g.pending.occupation); Assert.AreNotEqual(key, g.pending.key);
            g.Settle(g.pending.key); g.Validate();
            Assert.AreEqual(2, g.settled.Count); Assert.AreEqual(3600, g.City(14).grain);
            Assert.AreEqual(3000, g.City(2).troops); Assert.AreEqual(2,g.orders);
        }
        [Test] public void GuardConsumedOnceAndUndoStopsAtOpponent()
        {
            var g = Campaign.Start(0,0); g.Send(new[] {1,3},3000,g.Ready(1));
            var b = g.battle; var u = b.units[0]; var foe = b.units[3];
            foe.pos = Battle.P(5,8); b.tiles[foe.pos] = Tile.Road;
            Assert.AreEqual(75, b.Guarded(100,true));
            session.Begin(g); session.Apply(c => c.Play(0,MoveKind.Guard), true); session.Load();
            Assert.IsTrue(session.Game.battle.units[0].guard); session.Undo();
            Assert.IsFalse(session.Game.battle.units[0].guard);
            session.Apply(c => c.Play(0,MoveKind.Guard),true); session.Apply(c => c.EndTurn());
            Assert.IsFalse(session.CanUndo);
            session.Apply(c => c.battle.Act(c.battle.units[3],MoveKind.Strike,u.pos)); session.Load();
            Assert.IsFalse(session.Game.battle.units[0].guard);
        }
        [Test] public void LastRoundHoldingAndDisplacement()
        {
            Battle Ready(int round)
            {
                var c = Campaign.Start(0,0); c.Send(new[] {1,3},3000,c.Ready(1));
                var b = c.battle; b.units[5].pos = Battle.P(6,4); b.units[0].pos = b.objective; b.round = round;
                return b;
            }
            var held = Ready(9); held.EndSide(); held.EndSide(); held.EndSide();
            Assert.IsTrue(held.finished && held.victory);
            var late = Ready(10); late.EndSide(); late.EndSide();
            Assert.IsTrue(late.finished && !late.victory);
            var moved = Ready(1); moved.EndSide(); moved.EndSide();
            moved.Act(moved.units[0], MoveKind.Move, Battle.P(4,3));
            Assert.AreEqual(0, moved.held);
        }
        [Test] public void MonthResumesAfterEnemyActionAndDefenseReport()
        {
            var g = Campaign.Start(0,0);
            g.threats.Add(new Threat { owner = 1, from = 3, to = 1, troops = 2000 });
            g.EndMonth(); g.EnemyStep(); session.Begin(g); session.Load(); g = session.Game;
            Assert.IsTrue(g.closing); Assert.AreEqual(1, g.month); Assert.IsFalse(g.battle.HumanTurn);
            Assert.IsTrue(g.battle.units.Any(u => u.moved || u.done));
            while (!g.battle.HumanTurn) g.EnemyStep();
            g.Withdraw(); Assert.AreEqual(1, g.month); string key = g.pending.key;
            session.SaveAs(); session.Load(); g = session.Game; g.Settle(key); g.Validate();
            Assert.AreEqual(2,g.month); Assert.IsFalse(g.closing); Assert.IsFalse(g.Settle(key));
            Assert.AreEqual(1,g.City(1).owner); Assert.AreEqual(2,g.month);
        }
        [Test] public void FailedReadOrWriteKeepsTheCurrentTurn()
        {
            session.Begin(Campaign.Start(0,0)); var original = session.Game;
            string path = Path.Combine(folder,"invalid"); File.WriteAllText(path,"{}");
            Assert.Catch(() => session.Load(path)); Assert.AreSame(original, session.Game);
            Directory.CreateDirectory(Path.Combine(folder, "auto.json.writing"));
            Assert.Catch(() => session.Apply(c => c.Govern(1, Duty.Farm, c.Ready(1)),true));
            Assert.AreSame(original, session.Game); session.Load(); Assert.AreEqual(3,session.Game.orders);
        }
        [Test] public void EveryOpeningFrontierPlaysToAValidResult()
        {
            int total = 0;
            for (int e = 0; e < Atlas.Eras.Length; e++)
            foreach (var site in Atlas.Sites)
            foreach (var n in Atlas.Near(site.id))
            {
                var owner = Atlas.Eras[e].owners[Array.IndexOf(Atlas.Sites, site)];
                var c = Campaign.Start(e, owner);
                if (c.City(n).owner == owner) continue;
                c.Send(new[] { site.id, n },c.City(site.id).troops,c.Ready(site.id));
                Assert.IsNotNull(c.battle);
                for (int i = 0; i < 150 && c.pending == null; i++)
                {
                    if (c.battle.HumanTurn)
                    {
                        // The test driver supplies explicit commands in place of keyboard input.
                        var command = Opponent.Choose(c.battle);
                        if (command.unit < 0) c.EndTurn(); else c.Play(command.unit,command.kind,command.pos);
                    }
                    else c.EnemyStep();
                    c.Validate();
                }
                Assert.IsNotNull(c.pending); var key = c.pending.key; c.Settle(key); c.Validate();
                Assert.IsFalse(c.Settle(key)); total++;
            }
            Assert.AreEqual(44,total);
        }
    }
}
