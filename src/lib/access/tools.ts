export type ToolDefinition = {
  id: string;
  label: string;
  path: string;
  description: string;
};

export const HIDDEN_TOOLS = [
  "backup-center",
];

export const affiliateTools: ToolDefinition[] = [
  {
    id: "smartlink-analyzer",
    label: "Smartlink Analyzer",
    path: "/analyzer",
    description: "Trace redirects, inspect final domains, and prepare GEO checks.",
  },
  {
    id: "smartlink-creator",
    label: "Smartlink Creator",
    path: "/smartlink-creator",
    description: "Create simple routing links for country and device matching.",
  },
  {
    id: "identity-studio",
    label: "Identity Studio",
    path: "/identity-studio",
    description: "Prepare brand and campaign identity assets.",
  },
  {
    id: "proxy-generator",
    label: "Proxy Generator",
    path: "/proxy-generator",
    description: "Manage proxy setup planning without exposing credentials.",
  },
  {
    id: "utm-builder",
    label: "UTM Builder",
    path: "/utm-builder",
    description: "Draft campaign tracking links with consistent UTM values.",
  },
  {
    id: "link-shortener",
    label: "Link Shortener",
    path: "/link-shortener",
    description: "Create short-link workflows for future integration.",
  },
  {
    id: "twofa-vault",
    label: "Account Vault",
    path: "/twofa-vault",
    description: "Store account 2FA secrets and generate current verification codes.",
  },
  {
    id: "backup-center",
    label: "Backup Center",
    path: "/backup-center",
    description: "Export, import, and reset local toolkit data safely.",
  },
  {
    id: "owner-panel",
    label: "Owner Panel",
    path: "/owner-panel",
    description: "Manage local owner controls, permissions drafts, and activity summaries.",
  },
];

export function isToolHidden(toolId: string) {
  return HIDDEN_TOOLS.includes(toolId);
}

export function getVisibleTools() {
  return affiliateTools.filter((tool) => !isToolHidden(tool.id));
}

export function isToolAllowed(allowedTools: string[], toolId: string) {
  return allowedTools.includes("all") || allowedTools.includes(toolId);
}
