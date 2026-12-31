using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Han.Client
{
    public enum Binding { Confirm, Cancel, West, East, North, South, Next, End, Undo, Home, Fit, Save, Load, Help }

    [Serializable]
    public sealed class Preferences
    {
        public bool quick, muted, hints = true;
        public Key[] keys = { Key.Enter, Key.Escape, Key.A, Key.D, Key.W, Key.S, Key.Q, Key.Space, Key.Z,
            Key.Home, Key.F, Key.F5, Key.F9, Key.F1 };
        public static string Caption(Binding b) => new[] {"确认", "取消", "地图向西", "地图向东", "地图向北", "地图向南",
            "切换城池或部队", "结束回合或月份", "回退一步", "定位治所", "查看全图", "手动保存", "读取手动存档", "帮助"}[(int)b];
        public string KeyName(Binding b)
        {
            Key key=keys[(int)b];
            if(key==Key.Escape)return "Esc";
            if(key==Key.Space)return "空格";
            return key.ToString();
        }
        public static Preferences Read(string path)
        {
            if(File.Exists(path))
            {
                try
                {
                    var p=JsonUtility.FromJson<Preferences>(File.ReadAllText(path));
                    if(p?.keys!=null && p.keys.Length==new Preferences().keys.Length &&
                       p.keys.All(Allowed) && p.keys.Distinct().Count()==p.keys.Length) return p;
                }
                catch(Exception e) { Debug.LogWarning("按键设置无效，恢复默认。" + e.Message); }
            }
            return new Preferences();
        }
        public void Write(string path)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, JsonUtility.ToJson(this,true));
        }
        static bool Allowed(Key k) => k>Key.None && k<=Key.F12 && k!=Key.Tab && k!=Key.LeftShift && k!=Key.RightShift &&
            k!=Key.LeftCtrl && k!=Key.RightCtrl && k!=Key.LeftAlt && k!=Key.RightAlt && k!=Key.LeftMeta && k!=Key.RightMeta &&
            !(k>=Key.Digit1 && k<=Key.Digit9) && k!=Key.PageUp && k!=Key.PageDown &&
            k!=Key.UpArrow && k!=Key.DownArrow && k!=Key.LeftArrow && k!=Key.RightArrow;
        public string Rebind(Binding b,Key key)
        {
            if(!Allowed(key))return "此键留给焦点、选队或系统操作，请换一个键";
            int duplicate=Array.IndexOf(keys,key);
            if(duplicate!=-1 && duplicate!=(int)b)return "此键已用于「"+Caption((Binding)duplicate)+"」，请换一个键";
            keys[(int)b]=key;return null;
        }
    }
}
