import { describe, it, expect } from "vitest";
import {
  createEmptyPlanGroup,
  groupsToObjectives,
  objectivesToGroups,
  validatePlanningGroups,
} from "../planGroups";
import { emptyActionPlanObjective } from "@/types/plan";

describe("planGroups helpers", () => {
  it("groups flat objectives into ordered Objective & Goal sections cleanly", () => {
    const groups = objectivesToGroups([
      {
        ...emptyActionPlanObjective(),
        objectiveName: "Obj A",
        goalName: "Goal A",
        activity: "Task A1",
      },
      {
        ...emptyActionPlanObjective(),
        objectiveName: "Obj B",
        goalName: "Goal B",
        activity: "Task B1",
      },
      {
        ...emptyActionPlanObjective(),
        objectiveName: "Obj A",
        goalName: "Goal A",
        activity: "Task A2",
      },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].objectiveName).toBe("Obj A");
    expect(groups[0].rows.map((r) => r.activity)).toEqual(["Task A1", "Task A2"]);
    expect(groups[1].objectiveName).toBe("Obj B");
    expect(groups[1].rows.map((r) => r.activity)).toEqual(["Task B1"]);
  });

  it("supports unlimited groups and unlimited activity rows round-trip", () => {
    const manyGroups = Array.from({ length: 10 }, (_, gi) =>
      createEmptyPlanGroup({
        objectiveName: `Objective ${gi + 1}`,
        goalName: `Goal ${gi + 1}`,
        rows: Array.from({ length: 12 }, (_, ri) => ({
          ...emptyActionPlanObjective(),
          activity: `Activity ${gi + 1}.${ri + 1}`,
          kpi: "Metric",
          target: "100%",
        })),
      })
    );

    const flat = groupsToObjectives(manyGroups);
    expect(flat).toHaveLength(120);

    const regrouped = objectivesToGroups(flat);
    expect(regrouped).toHaveLength(10);
    expect(regrouped[9].rows).toHaveLength(12);
    expect(regrouped[9].objectiveName).toBe("Objective 10");
  });

  it("validates missing objective/goal names only on sections with activities", () => {
    const valid = [
      createEmptyPlanGroup({
        objectiveName: "Obj 1",
        goalName: "Goal 1",
        rows: [{ ...emptyActionPlanObjective(), activity: "Do work" }],
      }),
      createEmptyPlanGroup({ rowCount: 2 }), // trailing blank section ignored
    ];
    expect(validatePlanningGroups(valid)).toBeNull();

    const missingMeta = [
      createEmptyPlanGroup({
        objectiveName: "",
        goalName: "Goal 1",
        rows: [{ ...emptyActionPlanObjective(), activity: "Do work" }],
      }),
    ];
    expect(validatePlanningGroups(missingMeta)).toMatch(/Objective 1 and Goal 1/);

    expect(validatePlanningGroups([createEmptyPlanGroup({ rowCount: 3 })])).toMatch(
      /at least one planned activity/i
    );
  });
});
