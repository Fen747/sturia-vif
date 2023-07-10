import { type HttpFunction } from "@google-cloud/functions-framework";
import {
  generateVifImportFile,
  loaderVifOrder,
  sendVifImportFile,
  updateExportedOrders,
  cleanup,
} from "./lib/vif";

export const vifExport: HttpFunction = async function vifExport(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Method not allowed");
  }

  await loaderVifOrder();
  const { path, orders } = await generateVifImportFile();

  await Promise.all([updateExportedOrders(orders), sendVifImportFile(path)]);

  await cleanup(path);

  return res.status(200).json({ success: true });
};
