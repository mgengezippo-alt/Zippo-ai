
const express = require("express");

const app = express();

app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    app: "ZIPPO AI",
    status: "Backend running",
    companions: ["Alex", "Sofia"]
  });
});

app.listen(process.env.PORT || 3000, () => {
  console.log("ZIPPO AI backend is running");
});
