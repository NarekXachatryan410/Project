const { createTransport } = require("nodemailer")

class EmailService {
  async send(to, subject, html) {
    if (!process.env.MY_EMAIL || !process.env.PASSWORD_TOKEN) {
      throw new Error("Email credentials are not configured")
    }

    const transporter = createTransport({
      service: "gmail",
      auth: { user: process.env.MY_EMAIL, pass: process.env.PASSWORD_TOKEN },
    })

    await transporter.sendMail({ from: process.env.MY_EMAIL, to, subject, html })
  }
}

module.exports = new EmailService()
