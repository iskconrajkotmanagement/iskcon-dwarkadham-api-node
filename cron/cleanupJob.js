import cron from "node-cron";
import cloudinary from "../config/cloudinary.js";
import Media from "../modules/media/media.model.js";

// Run daily at 02:00 AM IST (20:30 UTC previous day → cron in UTC: 30 minutes past 20:00)
// Using '30 20 * * *' = 20:30 UTC = 02:00 IST hari bol

const startCleanupJob = () => {
  cron.schedule(
    "30 20 * * *",
    async () => {
      console.log("[Cleanup Job] Running daily media cleanup...");

      try {
        const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

        const staleMedia = await Media.find({
          in_use: false,
          updatedAt: { $lt: tenDaysAgo },
        });

        if (staleMedia.length === 0) {
          console.log("[Cleanup Job] No stale media to clean up.");
          return;
        }

        console.log(
          `[Cleanup Job] Found ${staleMedia.length} stale media record(s). Deleting...`,
        );

        const results = await Promise.allSettled(
          staleMedia.map(async (media) => {
            await cloudinary.uploader.destroy(media.public_id);
            await Media.findByIdAndDelete(media._id);
            console.log(`[Cleanup Job] Deleted: ${media.public_id}`);
          }),
        );

        const failed = results.filter((r) => r.status === "rejected");
        if (failed.length > 0) {
          console.error(
            `[Cleanup Job] ${failed.length} deletion(s) failed:`,
            failed.map((f) => f.reason),
          );
        }

        console.log("[Cleanup Job] Cleanup complete.");
      } catch (err) {
        console.error("[Cleanup Job] Error during cleanup:", err);
      }
    },
    {
      timezone: "Asia/Kolkata",
    },
  );

  console.log("[Cleanup Job] Daily media cleanup scheduled at 02:00 AM IST.");
};

export default startCleanupJob;
