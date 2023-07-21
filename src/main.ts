import { type HttpFunction } from "@google-cloud/functions-framework";
import {
  generateVifImportFile,
  loaderVifOrder,
  sendVifImportFile,
  updateExportedOrders,
  cleanup as cleanupFiles,
} from "./lib/vif";

export const vifExport: HttpFunction = async function vifExport(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Method not allowed");
  }

  async function cleanup(path?: string) {
    console.log("Cleaning up files...");
    await cleanupFiles(path);
    console.log("Cleaned files.");
  }

  console.log("Loading orders...");
  const { rootObjectCount } = await loaderVifOrder();

  if (!Number.isNaN(rootObjectCount) && Number(rootObjectCount) === 0) {
    console.log(`There is no orders to export. Aborting...`);

    await cleanup();
    return res.status(200).json({ success: true, count: 0 });
  }

  console.log(`Loaded ${rootObjectCount} orders. Generating CSV export...`);
  const { path, orders } = await generateVifImportFile();
  console.log(
    `Exported ${orders.length} orders at "${path.replace(/(\s)/g, `\\\$1`)}".`
  );

  // await Promise.all([
  //   (async () => {
  //     console.log("Applying tag to exported orders...");

  //     const timeLabel = "Successfuly Applied tag to exported orders in";
  //     console.time(timeLabel);
  //     await updateExportedOrders(orders);
  //     console.timeEnd(timeLabel);
  //   })(),
  //   (async () => {
  //     console.log("Send export file to VIF FTP server...");
  //     await sendVifImportFile(path);
  //     console.log("Sucessfuly sent export file to VIF FTP server.");
  //   })(),
  // ]).finally(() => cleanup(path));

  return res.status(200).json({ success: true, count: orders.length });
};
