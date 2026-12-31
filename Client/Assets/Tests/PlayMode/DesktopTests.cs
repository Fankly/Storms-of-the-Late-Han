using System;
using System.Collections;
using System.IO;
using System.Linq;
using Han.Client;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.TestTools;

namespace Han.Tests
{
    public class DesktopTests
    {
        GameRoot root;
        string directory;
        Mouse mouse;
        Keyboard keyboard;
#if UNITY_EDITOR
        InputSettings.EditorInputBehaviorInPlayMode priorRouting;
        InputSettings.BackgroundBehavior priorBackground;
#endif

        [SetUp]
        public void SetUp()
        {
            directory=Path.Combine(Application.temporaryCachePath,"HanTests",Guid.NewGuid().ToString("N"));
#if UNITY_EDITOR
            // A batch-mode editor has no focused Game view. Route our virtual devices
            // to the player for the test only, leaving project settings untouched.
            priorRouting=InputSystem.settings.editorInputBehaviorInPlayMode;
            priorBackground=InputSystem.settings.backgroundBehavior;
            InputSystem.settings.editorInputBehaviorInPlayMode=InputSettings.EditorInputBehaviorInPlayMode.AllDeviceInputAlwaysGoesToGameView;
            InputSystem.settings.backgroundBehavior=InputSettings.BackgroundBehavior.IgnoreFocus;
#endif
        }

        void StartGame(Campaign game=null)
        {
            if(game!=null)new Session(Path.Combine(directory,"campaign.json")).Begin(game);
            root=new GameObject("Test session").AddComponent<GameRoot>();
            root.ReviewMouse=mouse=InputSystem.AddDevice<Mouse>();
            root.ReviewKeyboard=keyboard=InputSystem.AddDevice<Keyboard>();
            root.StartAt(directory);
        }

        [UnityTearDown]
        public IEnumerator TearDown()
        {
            if(root)UnityEngine.Object.Destroy(root.gameObject);
            if(mouse?.added==true)InputSystem.RemoveDevice(mouse);
            if(keyboard?.added==true)InputSystem.RemoveDevice(keyboard);
#if UNITY_EDITOR
            InputSystem.settings.editorInputBehaviorInPlayMode=priorRouting;
            InputSystem.settings.backgroundBehavior=priorBackground;
#endif
            yield return null;
            if(Directory.Exists(directory))Directory.Delete(directory,true);
        }

        IEnumerator Press(Key key)
        {
            InputSystem.QueueStateEvent(keyboard,new KeyboardState(key));yield return null;
            InputSystem.QueueStateEvent(keyboard,new KeyboardState());yield return null;
            while(root.Loading)yield return null;
        }

        [UnityTest]
        public IEnumerator FocusFollowsBindingsAndModalCancelRestoresInvoker()
        {
            var p=new Preferences();
            Assert.IsNotNull(p.Rebind(Binding.Confirm,Key.PageDown));
            Assert.IsNotNull(p.Rebind(Binding.Confirm,Key.Space));
            Assert.IsNull(p.Rebind(Binding.Confirm,Key.R));
            Assert.IsNull(p.Rebind(Binding.Cancel,Key.X));
            p.Write(Path.Combine(directory,"controls.json"));
            StartGame();
            yield return null;
            Assert.AreEqual("begin",root.UI.Focus.id);
            yield return Press(Key.Enter);
            Assert.IsTrue(root.Opening);
            yield return Press(Key.R);
            Assert.IsTrue(root.Game.Free);
            Assert.AreEqual("military",root.UI.Focus.id);
            yield return Press(Key.Tab);
            Assert.IsTrue(root.UI.ShowFocus);
            var before=root.UI.Focus.id;
            yield return Press(Key.Space);
            CollectionAssert.AreEquivalent(new[]{"no","yes"},root.UI.Controls.Select(c=>c.id));
            yield return Press(Key.X);
            Assert.AreEqual(before,root.UI.Focus.id);
            Assert.AreEqual(1,root.Game.month);
            Assert.IsTrue(root.UI.Controls.All(c=>!string.IsNullOrWhiteSpace(c.name)));
        }

        [UnityTest]
        public IEnumerator WorldRestoresCameraLayerCityAndFocus()
        {
            var g=Campaign.Start(0,0);
            g.view.east=2.4f;g.view.north=10;g.view.zoom=1.31f;
            g.view.layer=1;g.view.selected=4;g.view.focus="govern";
            StartGame(g);
            yield return null;
            Assert.IsFalse(root.Fighting || root.Opening);
            Assert.AreEqual("govern",root.UI.Focus.id);
            Assert.AreEqual(4,root.Game.view.selected);
            Assert.AreEqual(1,root.Game.view.layer);
            var projected=root.Stage.Project(Diorama.Town(4));
            Assert.AreEqual(4,root.Stage.HitTown(projected));
            yield return Press(Key.Enter);
            Assert.IsNotNull(root.UI.Find("enact"));
            yield return Press(Key.Escape);
            Assert.AreEqual("govern",root.UI.Focus.id);
            Assert.AreEqual(projected,root.Stage.Project(Diorama.Town(4)));
        }

        [UnityTest]
        public IEnumerator ReturningCursorToActiveUnitCannotTriggerAnUnrelatedAction()
        {
            var g=Campaign.Start(0,0);
            g.Send(new[]{1,3},3000,g.Ready(1));
            StartGame(g);
            yield return null;
            Assert.AreEqual("pending",root.UI.Focus.id);
            yield return Press(Key.Enter);
            Assert.IsTrue(root.Fighting);
            yield return Press(Key.DownArrow);
            Assert.AreEqual("command",root.UI.Focus.id);
            yield return Press(Key.UpArrow);
            Assert.AreEqual("squad.0",root.UI.Focus.id);
            yield return Press(Key.Enter);
            Assert.IsTrue(root.Fighting && root.Game.battle.HumanTurn);
            Assert.IsFalse(root.Game.battle.units[0].moved);
            yield return Press(Key.DownArrow);
            yield return Press(Key.Escape);
            Assert.IsTrue(root.Fighting);
            yield return Press(Key.Escape);
            Assert.IsFalse(root.Fighting);
            Assert.AreEqual("pending",root.UI.Focus.id);
            Assert.AreEqual(3600,root.Game.City(1).grain);
        }

        [UnityTest]
        public IEnumerator BattlefieldGeometryMatchesHitTestsForEveryTerrain()
        {
            var covered=new System.Collections.Generic.HashSet<Tile>();
            foreach(var route in new[]{new[]{1,3},new[]{14,2},new[]{11,16},new[]{3,2}})
            {
                var game=Campaign.Start(0,route[0]==1?0:2);
                if(route[0]==3)
                {
                    foreach(var o in game.Here(3))o.owner=game.player;
                    game.City(3).owner=game.player;
                }
                game.Send(route,2000,game.Ready(route[0]));
                var battle=game.battle;
                Assert.IsNotNull(battle);
                using(var stage=new Diorama(true,game))
                {
                    foreach(float scale in new[]{.8125f,1f,1.125f,1.5f})
                    {
                        var area=new Rect(12,91,870,563);
                        stage.Frame(area,scale,game.view);
                        stage.SyncCombat(battle,0);
                        for(int p=0;p<Battle.Cells;p++)
                        {
                            var point=stage.Project(stage.Cell(p));
                            Assert.IsTrue(area.Contains(point),"outside board "+p);
                            Assert.AreEqual(p,stage.HitCell(point),battle.tiles[p].ToString());
                            covered.Add(battle.tiles[p]);
                        }
                        foreach(var u in battle.units)Assert.AreEqual(stage.Cell(u.pos),stage.ActorPosition(u.index));
                        Assert.AreEqual(-1,stage.HitCell(new Vector2(-10,-10)));
                    }
                }
                yield return null;
            }
            CollectionAssert.AreEquivalent(Enum.GetValues(typeof(Tile)),covered);
        }
    }
}
