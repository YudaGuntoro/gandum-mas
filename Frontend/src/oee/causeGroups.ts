export const causeGroups = [
  { value: "ADJUSTMENT", label: "Machine Adjustment / Setup", description: "Adjustment and setup" },
  { value: "BREAKDOWN", label: "Breakdown Unscheduled", description: "Engineering / technical" },
  { value: "OPERATIONAL", label: "Operational Delay", description: "Production or material delay" },
  { value: "EXTERNAL", label: "External Factor", description: "Power, utilities, or safety" },
] as const;
