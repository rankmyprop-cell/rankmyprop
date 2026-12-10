"use strict";

const RBAC_MODULES = [
  {
    key: "dashboard",
    label: "Dashboard & Monitoring",
    description: "Admin overview metrics and activity monitoring.",
    permissions: [
      { key: "dashboard.view", label: "View Dashboard", description: "Access the main admin overview." },
      { key: "activity.view", label: "View Activity Log", description: "View user signups, inactive users, and activity feed." }
    ]
  },
  {
    key: "firms",
    label: "Prop Firm Management",
    description: "Manage prop firms, rules, categories, offers, and filters.",
    supportsFirmScope: true,
    permissions: [
      { key: "firms.view", label: "View Prop Firms", description: "View prop firm directory and details." },
      { key: "firms.create", label: "Add Prop Firms", description: "Create new prop firm profiles." },
      { key: "firms.edit", label: "Edit Prop Firms", description: "Edit firm info, pricing, and payout details." },
      { key: "firms.rules.manage", label: "Manage Firm Rules", description: "Edit account models and evaluation rules." },
      { key: "firms.categories.manage", label: "Manage Firm Categories", description: "Assign Best Prop Firm categories and rankings." },
      { key: "firms.ratings.override", label: "Manage Rating Overrides", description: "Edit manual ratings and team review profiles." },
      { key: "firms.delete", label: "Delete Prop Firms", description: "Permanently delete prop firms." },
      { key: "offers.view", label: "View Offers", description: "View prop firm discount offers." },
      { key: "offers.manage", label: "Manage Offers", description: "Create and edit discount offers." },
      { key: "offers.delete", label: "Delete Offers", description: "Delete discount offers." },
      { key: "filters.manage", label: "Manage Filters", description: "Edit country, tag, and sort filter options." }
    ]
  },
  {
    key: "reviews",
    label: "Reviews & Moderation",
    description: "Moderate trader reviews, cashback requests, and claims.",
    permissions: [
      { key: "reviews.view", label: "View Reviews", description: "View submitted reviews and proof files." },
      { key: "reviews.approve", label: "Approve Reviews", description: "Approve reviews and award cashpoints." },
      { key: "reviews.reject", label: "Reject Reviews", description: "Reject submitted reviews." },
      { key: "reviews.delete", label: "Delete Reviews", description: "Permanently delete reviews." },
      { key: "moderation.cashback", label: "Moderate Cashback & Payouts", description: "Approve, pay, or reject cashback and withdrawal requests." },
      { key: "moderation.claims", label: "Moderate Claims", description: "Approve or reject account and purchase claims." },
      { key: "moderation.referrals", label: "Moderate Referrals & Ranko", description: "Approve or reject referral claims and Ranko credits." }
    ]
  },
  {
    key: "tickets",
    label: "Ticket & Support Management",
    description: "Handle support tickets and staff submissions.",
    permissions: [
      { key: "tickets.view", label: "View Tickets", description: "View support tickets and workspace." },
      { key: "tickets.reply", label: "Reply to Tickets", description: "Respond to and update support tickets." },
      { key: "tickets.assign", label: "Assign Tickets", description: "Assign tickets to staff members." },
      { key: "tickets.close", label: "Close / Reopen Tickets", description: "Close or reopen support tickets." },
      { key: "tickets.delete", label: "Delete Tickets", description: "Delete support tickets." },
      { key: "support.submissions.create", label: "Submit Proposals", description: "Queue firm/content changes for Super Admin approval." }
    ]
  },
  {
    key: "users",
    label: "User & Purchase Management",
    description: "Manage trader accounts, bans, purchases, and bonuses.",
    permissions: [
      { key: "users.view", label: "View Users", description: "View registered trader profiles and activity." },
      { key: "users.edit", label: "Edit Users", description: "Edit trader details and dashboard overrides." },
      { key: "users.suspend", label: "Suspend / Ban Users", description: "Ban or unban user accounts." },
      { key: "purchases.view", label: "View Purchases", description: "View tracked firm purchases." },
      { key: "purchases.bonus.manage", label: "Manage Next Bonus", description: "Set or clear Next Purchase Bonus overrides." }
    ]
  },
  {
    key: "content",
    label: "Blog & Content Management",
    description: "Manage Prop News, Guides, Strategies, Tutorials, Community, Giveaways, Events, and Games.",
    permissions: [
      { key: "blogs.view", label: "View Blogs", description: "View all blog CMS posts and videos." },
      { key: "blogs.create", label: "Create Blogs", description: "Create new blog posts and Watch Now videos." },
      { key: "blogs.edit", label: "Edit Blogs", description: "Edit existing blog posts and videos." },
      { key: "blogs.publish", label: "Publish / Unpublish Blogs", description: "Publish, unpublish, activate, or feature posts." },
      { key: "blogs.delete", label: "Delete Blogs", description: "Delete blog posts and videos." },
      { key: "community.manage", label: "Manage Community Posts", description: "Create, edit, and delete community posts." },
      { key: "giveaways.manage", label: "Manage Giveaways", description: "Create, edit, activate, and delete giveaways." },
      { key: "events.manage", label: "Manage Upcoming Events", description: "Create, edit, and delete upcoming events." },
      { key: "games.manage", label: "Manage Games & Quiz", description: "Manage quizzes, questions, and game reward claims." }
    ]
  },
  {
    key: "website",
    label: "Website Management",
    description: "Manage banners, promotional popups, and announcement bars.",
    permissions: [
      { key: "website.banners.manage", label: "Manage Banners", description: "Upload, save, and remove blog and dashboard banners." },
      { key: "website.popups.manage", label: "Manage Website Popups", description: "Create, schedule, and delete website popup campaigns." },
      { key: "website.announcements.manage", label: "Manage Announcements", description: "Edit top website bar and announcement hub." }
    ]
  },
  {
    key: "seo",
    label: "SEO Management",
    description: "Manage page copy, meta tags, and FAQs.",
    permissions: [
      { key: "seo.view", label: "View SEO Settings", description: "View Page Copy & SEO CMS entries." },
      { key: "seo.edit", label: "Edit Meta & Page Copy", description: "Edit headings, paragraphs, meta titles, and descriptions." },
      { key: "seo.delete", label: "Delete SEO Entries", description: "Delete Page Copy / SEO entries." },
      { key: "faqs.manage", label: "Manage FAQs", description: "Create, edit, and delete page and firm FAQs." }
    ]
  },
  {
    key: "notifications",
    label: "Notifications & Emails",
    description: "Manage web push notifications and newsletter subscribers.",
    permissions: [
      { key: "push.view", label: "View Push Logs", description: "View web push notification send history." },
      { key: "push.send", label: "Send Push Notifications", description: "Send web push broadcasts." },
      { key: "newsletter.view", label: "View Subscribers", description: "View and search newsletter subscribers." },
      { key: "newsletter.export", label: "Export Subscribers", description: "Copy or export subscriber lists as CSV/PDF." }
    ]
  },
  {
    key: "rbac",
    label: "Admin & Security Management",
    description: "Super Admin exclusive controls for roles, staff accounts, and security logs.",
    superAdminOnly: true,
    permissions: [
      { key: "rbac.roles.manage", label: "Manage Roles", description: "Create, edit, and delete custom roles." },
      { key: "rbac.admins.manage", label: "Manage Admin Accounts", description: "Create staff accounts, reset passwords, suspend, unlock, and delete." },
      { key: "rbac.audit.view", label: "View Security & Activity Logs", description: "Monitor administrative audit logs and login history." },
      { key: "support.accounts.manage", label: "Manage Legacy Support Accounts", description: "Manage support IDs and submission approvals." }
    ]
  }
];

const ALL_PERMISSION_KEYS = new Set(
  RBAC_MODULES.flatMap((mod) => mod.permissions.map((p) => p.key))
);

const DEFAULT_ROLES = [
  {
    id: "super-admin",
    name: "Super Admin",
    description: "Complete unrestricted authority across all RankMyProp modules, roles, staff accounts, and security controls.",
    permissions: Array.from(ALL_PERMISSION_KEYS),
    status: "active",
    isSystem: true
  },
  {
    id: "firm-representative",
    name: "Firm Representative",
    description: "Scoped access to view and update only assigned prop firm profiles and rules.",
    permissions: ["dashboard.view", "firms.view", "firms.edit", "firms.rules.manage", "reviews.view"],
    status: "active",
    isSystem: false
  },
  {
    id: "ticket-manager",
    name: "Ticket Manager",
    description: "Manage support tickets, reply to traders, and close/reopen tickets without delete privileges.",
    permissions: ["dashboard.view", "tickets.view", "tickets.reply", "tickets.assign", "tickets.close", "reviews.view"],
    status: "active",
    isSystem: false
  },
  {
    id: "reviews-moderator",
    name: "Reviews & Moderation Manager",
    description: "Moderate trader reviews, cashback requests, and account claims.",
    permissions: ["dashboard.view", "reviews.view", "reviews.approve", "reviews.reject", "moderation.cashback", "moderation.claims", "moderation.referrals"],
    status: "active",
    isSystem: false
  },
  {
    id: "blog-manager",
    name: "Content & Blog Manager",
    description: "Create, edit, and publish blog articles, videos, community posts, giveaways, and events.",
    permissions: ["dashboard.view", "blogs.view", "blogs.create", "blogs.edit", "blogs.publish", "community.manage", "giveaways.manage", "events.manage"],
    status: "active",
    isSystem: false
  },
  {
    id: "seo-manager",
    name: "SEO & Website Manager",
    description: "Manage page copy, SEO metadata, FAQs, banners, and website popups.",
    permissions: ["dashboard.view", "seo.view", "seo.edit", "faqs.manage", "website.banners.manage", "website.popups.manage", "website.announcements.manage"],
    status: "active",
    isSystem: false
  }
];

const PAGE_PERMISSION_MAP = {
  "dashboard-admin.html": "dashboard.view",
  "admin-activity.html": "activity.view",
  "admin-firm-details.html": "firms.view",
  "admin-best-indian-prop-firms.html": "firms.categories.manage",
  "admin-offers.html": "offers.view",
  "admin-filters.html": "filters.manage",
  "admin-reviews.html": "reviews.view",
  "admin-moderation.html": "moderation.cashback",
  "admin-clients.html": "users.view",
  "admin-purchases.html": "purchases.view",
  "admin-support-access.html": "support.accounts.manage",
  "admin-propnews.html": "blogs.view",
  "admin-trading-guides.html": "blogs.view",
  "admin-funding-strategies.html": "blogs.view",
  "admin-trading-psychology.html": "blogs.view",
  "admin-beginner-tutorials.html": "blogs.view",
  "admin-community.html": "community.manage",
  "admin-giveaways.html": "giveaways.manage",
  "admin-events.html": "events.manage",
  "admin-games.html": "games.manage",
  "admin-blog-banner.html": "website.banners.manage",
  "admin-website-popup.html": "website.popups.manage",
  "admin-announcements.html": "website.announcements.manage",
  "admin-content-cms.html": "seo.view",
  "admin-faqs.html": "faqs.manage",
  "admin-push.html": "push.view",
  "admin-newsletter.html": "newsletter.view",
  "admin-roles.html": "rbac.roles.manage",
  "admin-staff.html": "rbac.admins.manage",
  "admin-security-logs.html": "rbac.audit.view"
};

function sanitizePermissions(list = []) {
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.map((p) => String(p || "").trim()).filter((p) => ALL_PERMISSION_KEYS.has(p))));
}

module.exports = {
  RBAC_MODULES,
  ALL_PERMISSION_KEYS,
  DEFAULT_ROLES,
  PAGE_PERMISSION_MAP,
  sanitizePermissions
};
