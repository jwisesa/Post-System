import { PLATFORMS, PRODUCTION_TYPES } from "@/lib/tech-spec/schema";

type Props = { project?: { name: string; productionType: string; platforms: string[]; unitCount: number | null; code?: string } };

export function ProjectFields({ project }: Props) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <label>
        <span>Nama project</span>
        <input name="name" required defaultValue={project?.name} />
      </label>
      <label>
        <span>Tipe produksi</span>
        <select name="productionType" defaultValue={project?.productionType}>
          {PRODUCTION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Jumlah episode / reel</span>
        <input name="unitCount" type="number" inputMode="numeric" enterKeyHint="done" min={1} defaultValue={project?.unitCount ?? ""} />
      </label>
      <label>
        <span>Kode project (untuk nama file)</span>
        <input name="code" maxLength={8} autoCapitalize="characters" autoComplete="off" pattern="[A-Za-z0-9]*" placeholder="mis. RDK" defaultValue={project?.code ?? ""} />
      </label>
      <fieldset className="md:col-span-3">
        <legend className="mb-2 text-xs font-semibold text-ink-2">Platform tujuan</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {PLATFORMS.map((p) => (
            <label key={p} className="check">
              <input type="checkbox" name="platforms" value={p} defaultChecked={project?.platforms.includes(p)} /> {p}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
