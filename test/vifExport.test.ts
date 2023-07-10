import chai from "chai";
import chaiHttp from "chai-http";
import express from "express";

import { vifExport } from "../src/index";

const app = express();
app.use("/", vifExport);

chai.use(chaiHttp);
const expect = chai.expect;

describe("VIF Eport", () => {
  it("200 on POST", function (done) {
    chai
      .request(app)
      .post("/")
      .end((err, res) => {
        expect(err).to.be.null;
        expect(res).to.have.status(200);
        expect(res.body).to.deep.equal({ success: true });
        done();
      });
  });
  it("405 on GET", function (done) {
    chai
      .request(app)
      .get("/")
      .end((err, res) => {
        expect(err).to.be.null;
        expect(res).to.have.status(405);
        done();
      });
  });
});
