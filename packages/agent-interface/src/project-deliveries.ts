import { StudioRecordStore } from "./project-store.js";
import { createHash } from "node:crypto";
import {
  ProjectSnapshotSchema,
  type TimelineSpec,
  type ProjectSnapshot,
  type ScenarioType,
} from "@platform/contracts";
type Delivery = ProjectSnapshot["deliveries"][number];
export function recordProjectDelivery(
  timeline: TimelineSpec,
  result: Delivery & Record<string, unknown>,
) {
  const records = new StudioRecordStore();
  const id = createHash("sha256").update(result.mp4Path).digest("hex");
  try {
    records.write({
      records: [
        {
          lane: timeline.scenario,
          key:
            timeline.scenario +
            "/library/deliveries/" +
            encodeURIComponent(timeline.projectId) +
            "/" +
            id,
          value: {
            id,
            name: timeline.title,
            value: {
              ...result,
              projectId: timeline.projectId,
              lane: timeline.scenario,
              createdAt: new Date().toISOString(),
            },
          },
        },
      ],
    });
  } finally {
    records.close();
  }
}
export function allProjectDeliveries(
  records: StudioRecordStore,
  lane: ScenarioType,
) {
  return records
    .list({ lane, prefix: lane + "/library/deliveries/" })
    .filter((row) => !row.deleted)
    .map(
      (row) =>
        row.value.value as Delivery & {
          createdAt: string;
          projectId: string;
          lane: ScenarioType;
        },
    );
}
export function withProjectDeliveries(
  records: StudioRecordStore,
  lane: ScenarioType,
  project: ProjectSnapshot,
): ProjectSnapshot {
  const id = project.sku?.skuId ?? project.topic?.projectId;
  const saved = records
    .list({
      lane,
      prefix:
        lane + "/library/deliveries/" + encodeURIComponent(id ?? "") + "/",
    })
    .filter((row) => !row.deleted)
    .map((row) => row.value.value as Delivery & { createdAt: string })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const seen = new Set<string>();
  return {
    ...project,
    deliveries: [...saved, ...project.deliveries].filter((item) => {
      if (seen.has(item.mp4Path)) return false;
      seen.add(item.mp4Path);
      return true;
    }),
  };
}

export function readProjectRecord(records: StudioRecordStore, raw: unknown) {
  const row = records.get(raw);
  if (!row || row.deleted || row.key.startsWith(row.lane + "/library/"))
    return row;
  return {
    ...row,
    value: withProjectDeliveries(
      records,
      row.lane as ScenarioType,
      ProjectSnapshotSchema.parse(row.value),
    ),
  };
}
