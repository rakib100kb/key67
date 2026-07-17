export type ActivityItem = {
  id: string;
  memberName: string;
  tool: string;
  timestamp: string;
};

export const activityStorageKey = "affiliate_toolkit_activity";

export function getActivities(): ActivityItem[] {
  try {
    const storedActivities = window.localStorage.getItem(activityStorageKey);
    const activities = storedActivities
      ? (JSON.parse(storedActivities) as Partial<ActivityItem>[])
      : [];
    return activities.map((activity) => ({
      id: activity.id || `${activity.timestamp}-${activity.tool}`,
      memberName: activity.memberName || "Unknown",
      tool: activity.tool || "Unknown Tool",
      timestamp: activity.timestamp || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export function recordActivity(tool: string) {
  const nextActivity: ActivityItem = {
    id: `${Date.now()}-${tool}`,
    memberName: getSessionMemberName(),
    tool,
    timestamp: new Date().toISOString(),
  };
  const activities = [nextActivity, ...getActivities()].slice(0, 100);
  window.localStorage.setItem(activityStorageKey, JSON.stringify(activities));
  return activities;
}

function getSessionMemberName() {
  try {
    const session = JSON.parse(
      window.localStorage.getItem("affiliate_toolkit_session") || "{}",
    ) as { role?: string; memberName?: string };

    if (session.role === "owner") {
      return "Owner";
    }

    return session.memberName || "Member";
  } catch {
    return "Unknown";
  }
}
