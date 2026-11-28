// Board vocabulary — unchanged from the original artifact.
export const EPICS = ["Foundation & data model","Sales App","Zoho integration & clean-up","Management dashboards","Lender intelligence (business)","Matching fundamentals","Proprietary indices","Future releases"];
export const STATUS = [["todo","To Do"],["in_progress","In Progress"],["in_review","In Review"],["done","Done"]];
export const STATUS_ALL = [["backlog","Backlog"]].concat(STATUS);
export const PRIORITIES = ["P0","P1","P2","P3"];
export const TYPES = ["Feature","Bug","Chore","Milestone"];
export const OWNERS = ["Eng 1 · Tech lead","Eng 2 · Mobile","Eng 3 · Backend & Zoho","Zoho admin","Credit Ops","Devesh","Founders","Sales Head","Unassigned"];
export const IDEA_SOURCES = ["Sales team","Credit Ops","Founders","Customer","Banker","Connector","Tech team"];
export const VIEWS = ["timeline","backlog","board","ideas"];
export const DEFAULT_CONFIG = { currentSprint: "S1", wipLimit: 3, sprints: [] };
export const ROLES = [["viewer","Viewer · read only"],["contributor","Contributor · edit tasks, ideas, comments"],["editor","Editor · plus sprint settings, deletes, import and export"]];
