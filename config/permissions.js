export const ADMIN_TABS = [
  { id: "dashboard", label: "Dashboard", path: "/admin/dashboard", description: "Overview stats & metrics" },
  { id: "guesthouse", label: "Guest House", path: "/admin/guesthouse", description: "Manage room bookings and requests" },
  { id: "events", label: "Events", path: "/admin/events", description: "Create and update temple events" },
  { id: "blogs", label: "Blogs", path: "/admin/blogs", description: "Publish and manage articles" },
  { id: "videos", label: "Videos", path: "/admin/videos", description: "Manage YouTube video links and playlists" },
  { id: "darshan", label: "Darshan", path: "/admin/darshan", description: "Daily & festival darshan photos" },
  { id: "gallery", label: "Gallery", path: "/admin/gallery", description: "Photo galleries and albums" },
  { id: "posters", label: "Posters", path: "/admin/posters", description: "Event posters and promotional banners" },
  { id: "forms", label: "Forms", path: "/admin/forms", description: "Dynamic public forms builder" },
  { id: "submissions", label: "Submissions", path: "/admin/submissions", description: "Form and contact enquiry submissions" },
  { id: "donations", label: "Donations", path: "/admin/donations", description: "Donation records and receipts" },
];

export const ALL_TAB_IDS = ADMIN_TABS.map((tab) => tab.id);
