export type ActivityCategory =
  | "session" | "invoice" | "cheque" | "stock" | "product"
  | "shop" | "return" | "dispatch" | "report" | "staff";

export type Tone = "neutral" | "success" | "warning" | "danger";

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  session: "Sign-ins",
  invoice: "Invoices",
  cheque: "Cheques",
  stock: "Stock",
  product: "Products",
  shop: "Shops",
  return: "UC returns",
  dispatch: "Dispatch",
  report: "Reports",
  staff: "Staff accounts",
};

export const ROLE_NAME: Record<string, string> = {
  admin: "Admin",
  sales_rep: "Sales rep",
  driver: "Driver",
};

interface ActionDef {
  category: ActivityCategory;
  label: string;
  tone: Tone;
}

export const ACTIONS: Record<string, ActionDef> = {
  "session.start":   { category: "session", label: "Started using the system", tone: "neutral" },
  "session.end":     { category: "session", label: "Signed out", tone: "neutral" },

  "invoice.create":  { category: "invoice", label: "Created an invoice", tone: "success" },
  "invoice.update":  { category: "invoice", label: "Edited an invoice", tone: "neutral" },
  "invoice.delete":  { category: "invoice", label: "Deleted an invoice", tone: "danger" },

  "cheque.deposit":    { category: "cheque", label: "Marked a cheque as deposited", tone: "success" },
  "cheque.reschedule": { category: "cheque", label: "Rescheduled a cheque", tone: "warning" },
  "cheque.edit":       { category: "cheque", label: "Edited a cheque", tone: "neutral" },
  "cheque.delete":     { category: "cheque", label: "Deleted a cheque", tone: "danger" },

  "stock.add":           { category: "stock", label: "Added stock to a warehouse", tone: "success" },
  "stock.adjust_add":    { category: "stock", label: "Added units to a stock record", tone: "success" },
  "stock.adjust_remove": { category: "stock", label: "Removed units from a stock record", tone: "warning" },
  "stock.transfer":      { category: "stock", label: "Transferred stock between warehouses", tone: "neutral" },
  "stock.delete":        { category: "stock", label: "Deleted a stock record", tone: "danger" },

  "product.create":     { category: "product", label: "Added a product", tone: "success" },
  "product.update":     { category: "product", label: "Edited a product", tone: "neutral" },
  "product.activate":   { category: "product", label: "Activated a product", tone: "neutral" },
  "product.deactivate": { category: "product", label: "Deactivated a product", tone: "warning" },
  "product.delete":     { category: "product", label: "Deleted a product", tone: "danger" },

  "shop.create": { category: "shop", label: "Added a shop", tone: "success" },
  "shop.update": { category: "shop", label: "Edited a shop", tone: "neutral" },
  "shop.delete": { category: "shop", label: "Deleted a shop", tone: "danger" },

  "return.create":               { category: "return", label: "Added a UC return", tone: "success" },
  "return.update":               { category: "return", label: "Edited a UC return", tone: "neutral" },
  "return.delete":               { category: "return", label: "Deleted a UC return", tone: "danger" },
  "return.sent_to_ceat":         { category: "return", label: "Marked a UC return as sent to CEAT", tone: "neutral" },
  "return.ceat_acknowledged":    { category: "return", label: "Marked a UC return as acknowledged by CEAT", tone: "neutral" },
  "return.replacement_received": { category: "return", label: "Marked a UC replacement as received", tone: "success" },
  "return.undo":                 { category: "return", label: "Undid a UC return step", tone: "warning" },

  "dispatch.create":        { category: "dispatch", label: "Planned a dispatch", tone: "success" },
  "dispatch.start":         { category: "dispatch", label: "Started a dispatch", tone: "neutral" },
  "dispatch.stop_delivered":{ category: "dispatch", label: "Marked a stop as delivered", tone: "success" },
  "dispatch.stop_skipped":  { category: "dispatch", label: "Skipped a stop", tone: "warning" },
  "dispatch.delete":        { category: "dispatch", label: "Deleted a dispatch", tone: "danger" },

  "report.export_excel": { category: "report", label: "Downloaded an Excel report", tone: "neutral" },
  "report.export_pdf":   { category: "report", label: "Printed or saved a PDF report", tone: "neutral" },

  "staff.create":      { category: "staff", label: "Created a staff account", tone: "success" },
  "staff.update":      { category: "staff", label: "Edited a staff account", tone: "neutral" },
  "staff.role_change": { category: "staff", label: "Changed a staff role", tone: "warning" },
  "staff.activate":    { category: "staff", label: "Activated a staff account", tone: "neutral" },
  "staff.deactivate":  { category: "staff", label: "Deactivated a staff account", tone: "warning" },
  "staff.delete":      { category: "staff", label: "Deleted a staff account", tone: "danger" },
};

export function actionMeta(action: string): ActionDef {
  return ACTIONS[action] ?? { category: "session", label: action, tone: "neutral" };
}