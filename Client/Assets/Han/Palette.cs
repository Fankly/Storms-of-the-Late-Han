using UnityEngine;

namespace Han.Client
{
    public static class Palette
    {
        public static Color Hex(uint rgb, float alpha = 1) => new Color((rgb >> 16) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, alpha);
        public static Color Fade(Color c, float alpha) { c.a = alpha; return c; }
        public static Color Ink => Hex(0x153538);
        public static Color Dark => Hex(0x10272C);
        public static Color Jade => Hex(0x225453);
        public static Color Deep => Hex(0x0B2024);
        public static Color Rice => Hex(0xF3E8CB);
        public static Color Soft => Hex(0xE8DAB8);
        public static Color Snow => Hex(0xFFFAE9);
        public static Color Gold => Hex(0xD6AF68);
        public static Color Bright => Hex(0xFFE4A1);
        public static Color Red => Hex(0xA03926);
        public static Color Clay => Hex(0xD25934);
        public static Color Mint => Hex(0x98DDC3);
        public static Color Quiet => Hex(0x5E685E);
        public static Color Allied => Hex(0x087F78);
        public static Color Enemy => Hex(0xB23623);
        public static Color Banner(string faction)
        {
            switch (faction)
            {
                case "蜀汉": case "刘备": case "公孙瓒": return Hex(0x14675C);
                case "黄巾军": case "吕布": case "马超": return Hex(0xAA6618);
                case "汉廷": case "董卓": return Hex(0xA23628);
                case "曹魏": case "曹操": return Hex(0x32558B);
                case "袁绍": return Hex(0x77467A);
                case "益州": case "刘焉": case "张鲁": return Hex(0x51598A);
                case "马腾": return Hex(0x36777C);
                default: return Hex(0x696762);
            }
        }
    }
}
