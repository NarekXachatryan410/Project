const { verify } = require("jsonwebtoken")
const userRepository = require("../repositories/userRepository")

async function authMiddlware(req, res, next) {
    const authHeader = req.headers.authorization
    if(!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).send({error: "Token is not provided"})
    }
    const token = authHeader.split(" ")[1]
    try {
        const decoded = verify(token, process.env.JWT_SECRET)
        const user = await userRepository.findById(decoded.id)
        if(!user || !user.isVerified) throw new Error("User is not verified")
        req.user = decoded
        next()
    } catch {
        res.status(401).send({error: "You have to verify your identity"})
    }
}

module.exports = {authMiddlware}