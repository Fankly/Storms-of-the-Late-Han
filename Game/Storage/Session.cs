using System;
using System.IO;
using System.Runtime.Serialization.Json;

namespace Han
{
    // A checkpoint includes at most one reversible player order, never an object graph of scenes.
    [Serializable]
    public sealed class Checkpoint
    {
        public Campaign active, previous;

        public void Validate()
        {
            Campaign.Require(active != null, "存档中没有有效进度");
            active.Validate();
            if (previous == null) return;
            previous.Validate();
            Campaign.Require(active.id == previous.id && active.elapsed == previous.elapsed &&
                active.settled.Count == previous.settled.Count && (active.Free && previous.Free ||
                active.battle?.HumanTurn == true && previous.battle?.HumanTurn == true &&
                active.battle.number == previous.battle.number && active.battle.round == previous.battle.round),
                "回退记录跨越了行动边界");
        }
    }

    public sealed class Session
    {
        readonly string file;
        readonly DataContractJsonSerializer codec = new DataContractJsonSerializer(typeof(Checkpoint));
        Checkpoint current;
        public Campaign Game => current?.active;
        public bool CanUndo => current?.previous != null;
        public bool Exists => File.Exists(file);

        public Session(string file) { this.file = file; }

        public byte[] Encode(Checkpoint data)
        {
            using (var stream = new MemoryStream())
            {
                codec.WriteObject(stream, data);
                return stream.ToArray();
            }
        }
        public Checkpoint Decode(byte[] data)
        {
            using (var stream = new MemoryStream(data, false))
            {
                var checkpoint = (Checkpoint)codec.ReadObject(stream);
                checkpoint.Validate();
                return checkpoint;
            }
        }
        public void Load(string source = null)
        {
            var loaded = Decode(File.ReadAllBytes(source ?? file));
            if (source != null) Save(loaded, file);
            current = loaded;
        }
        public void SaveAs(string destination = null) => Save(current, destination ?? file);
        void Save(Checkpoint data, string destination)
        {
            data.Validate();
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(destination)));
            string temp = destination + ".writing";
            try
            {
                var bytes = Encode(data);
                using (var output = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    output.Write(bytes, 0, bytes.Length);
                    output.Flush(true);
                }
                if (File.Exists(destination)) File.Replace(temp, destination, null);
                else File.Move(temp, destination);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        void Commit(Checkpoint next)
        {
            Save(next, file);
            current = next;
        }
        public void Begin(Campaign opening) => Commit(new Checkpoint { active = opening });
        public void Undo()
        {
            Campaign.Require(CanUndo, "已经到达回退边界");
            Commit(new Checkpoint { active = current.previous });
        }
        // Stage changes on a private copy. A rejected order or failed disk write keeps
        // the exact old turn and report available for retry, including the undo cursor.
        public void Apply(Action<Campaign> command, bool reversible = false)
        {
            var next = Decode(Encode(new Checkpoint { active = Game }));
            command(next.active);
            if (reversible && (next.active.Free || next.active.battle?.HumanTurn == true)) next.previous = Game;
            Commit(next);
        }
    }
}
