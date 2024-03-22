import { inspect } from 'node:util'

const webhooksUrl = process.env.WEBHOOK_URL

export async function reportError(error: unknown) {
    if (!webhooksUrl) return

    try {
        console.error(
            inspect(error, {
                showHidden: false,
                depth: null,
                colors: true,
            })
        )

        await fetch(webhooksUrl, {
            method: 'POST',
            body: JSON.stringify({
                type: 'mrkdwn',
                text: `*Nouvelle erreur sur VIF:*`,
                attachments: [
                    {
                        text:
                            '```\n' +
                            inspect(error, {
                                showHidden: false,
                                depth: null,
                                colors: false,
                            }) +
                            '\n```',
                    },
                ],
            }),
            headers: {
                'Content-type': 'application/json',
                Accept: 'application/json',
            },
        })
    } catch (e) {
        console.error(e)
    }
}
