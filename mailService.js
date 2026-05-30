const nodemailer = require("nodemailer");

const sendLeaveMail = async (data) => {
  try {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
      console.warn("Skipping leave mail: GMAIL_USER and GMAIL_APP_PASSWORD are not configured.");
      return;
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD
      }
    });

    const mailOptions = {
      from: process.env.GMAIL_USER,
      to: "herally984@gmail.com",
      subject: `Leave Notification: ${data.name} | ${data.date}`,
      html: `
      <div style="font-family: Arial, sans-serif; padding:20px; line-height:1.6">

      <h2>Leave Request Notification</h2>

      <p>Dear HR Team,</p>

      <p>
      <strong>${data.name}</strong> has requested leave with following details:
      </p>

      <p>
      <strong>Date:</strong> ${data.date}<br/>
      <strong>Reason:</strong> ${data.reason}<br/>
      <strong>Contact:</strong> ${data.phone || "Not Provided"}
      </p>

      <br/>

      <p>
      Regards,<br/>
      <strong>${data.name}</strong><br/>
      HerAlly System
      </p>

      </div>
      `
    };

    await transporter.sendMail(mailOptions);

  } catch (error) {
    console.log("Mail Error:", error);
  }
};

module.exports = sendLeaveMail;
