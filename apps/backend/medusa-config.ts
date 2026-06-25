import {
	loadEnv,
	defineConfig,
	Modules,
	ContainerRegistrationKeys
} from '@medusajs/framework/utils'
import { OrderTypes, Context } from '@medusajs/framework/types'
import { EntityManager } from '@medusajs/framework/mikro-orm/knex'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

let nanoidAlphanumeric: (() => string) | undefined

async function generateCustomDisplayId(
	order: OrderTypes.CreateOrderDTO,
	sharedContext: Context
): Promise<string> {
	if (!nanoidAlphanumeric) {
		const { customAlphabet } = await import('nanoid')
		nanoidAlphanumeric = customAlphabet(
			'1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
			10
		)
	}
	const manager = sharedContext.manager as EntityManager | undefined
	let customId: string = ''
	let isUnique = false
	while (!isUnique) {
		customId = nanoidAlphanumeric()
		// Use the manager to run a raw SQL query against the order table
		const existing = await manager?.execute(
			`SELECT id FROM "order" WHERE custom_display_id = '${customId}' LIMIT 1`
		)
		isUnique = !existing || existing.length === 0
	}
	return customId
}

module.exports = defineConfig({
	projectConfig: {
		redisUrl: process.env.REDIS_URL,
		databaseUrl: process.env.DATABASE_URL,
		http: {
			storeCors: process.env.STORE_CORS!,
			adminCors: process.env.ADMIN_CORS!,
			authCors: process.env.AUTH_CORS!,
			jwtSecret: process.env.JWT_SECRET,
			cookieSecret: process.env.COOKIE_SECRET,
			restrictedFields: {
				store: [
					'complaint',
					'complaints',
					'customer_tag',
					'customer_tags',
					'order_note',
					'order_notes',
					'inventory_quantity'
				]
			}
		},
		sessionOptions: {
			ttl: 1000 * 60 * 60 * 24 * 30 // 30 days in milliseconds
		},
		workerMode: (process.env.WORKER_MODE || 'shared') as 'shared' | 'worker' | 'server'
	},
	featureFlags: {
		caching: true, //https://docs.medusajs.com/resources/infrastructure-modules/caching#install-the-caching-module
		index_engine: true, //https://docs.medusajs.com/learn/fundamentals/module-links/index-module#content
		rbac: true,
		// rbac_filter_fields: true,
		// translation: true,
		view_configurations: true
	},
	admin: {
		disable: process.env.ADMIN_DISABLED === 'true' || false,
		path: (process.env.ADMIN_PATH || '/dashboard') as `/${string}`,
		storefrontUrl: process.env.MEDUSA_STOREFRONT_URL || 'http://localhost:5173',
		backendUrl: process.env.MEDUSA_BACKEND_URL || 'http://localhost:9000',
		vite: () => ({
			plugins: [
				{
					name: 'inject-favicon',
					transformIndexHtml: (html: string) =>
						html.replace(
							/<link rel="icon" href="data:," data-placeholder-favicon \/>/,
							'<link rel="icon" type="image/svg+xml" href="/static/favicon.svg" />'
						)
				}
			]
		})
	},
	modules: [
		{
			resolve: '@medusajs/medusa/auth',
			dependencies: [Modules.CACHE, ContainerRegistrationKeys.LOGGER],
			options: {
				providers: [
					// other providers...
					{
						resolve: '@medusajs/medusa/auth-emailpass',
						id: 'emailpass',
						options: {
							// options...
						}
					}
				]
			}
		},
		{
			resolve: '@medusajs/medusa/caching',
			options: {
				providers: [
					{
						resolve: '@medusajs/caching-redis',
						id: 'caching-redis',
						// Optional, makes this the default caching provider
						is_default: true,
						options: {
							redisUrl: process.env.CACHE_REDIS_URL
							// more options...
						}
					}
				]
			}
		},
		{
			resolve: '@medusajs/medusa/event-bus-redis',
			options: {
				redisUrl: process.env.EVENTS_REDIS_URL,
				jobOptions: {
					removeOnComplete: {
						// keep jobs for 1 hour or up to 1000 jobs
						age: 3600,
						count: 1000
					},
					removeOnFail: {
						// keep jobs for 1 hour or up to 1000 jobs
						age: 3600,
						count: 1000
					}
				}
			}
		},
		// {
		// 	resolve: '@medusajs/medusa/file',
		// 	options: {
		// 		providers: [
		// 			{
		// 				resolve: 'medusa-plugin-r2',
		// 				id: 'r2',
		// 				options: {
		// 					region: process.env.R2_REGION,
		// 					bucket: process.env.R2_BUCKET,
		// 					accessKeyId: process.env.R2_ACCESS_KEY_ID,
		// 					secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
		// 					fileUrl: process.env.R2_FILE_URL,
		// 					endpoint: process.env.R2_ENDPOINT,
		// 					privateRegion: process.env.R2_PRIVATE_REGION,
		// 					privateBucket: process.env.R2_PRIVATE_BUCKET,
		// 					privateAccessKeyId: process.env.R2_PRIVATE_ACCESS_KEY_ID,
		// 					privateSecretAccessKey: process.env.R2_PRIVATE_SECRET_ACCESS_KEY,
		// 					privateEndpoint: process.env.R2_PRIVATE_ENDPOINT
		// 				}
		// 			}
		// 		]
		// 	}
		// },
		{
			resolve: '@medusajs/medusa/fulfillment',
			options: {
				providers: [
					{
						resolve: '@medusajs/medusa/fulfillment-manual',
						id: 'manual'
					}
				]
			}
		},
		{
			resolve: '@medusajs/index'
		},
		{
			resolve: '@medusajs/medusa/locking',
			options: {
				providers: [
					{
						resolve: '@medusajs/medusa/locking-redis',
						id: 'locking-redis',
						// set this if you want this provider to be used by default
						// and you have other Locking Module Providers registered.
						is_default: true,
						options: {
							redisUrl: process.env.LOCKING_REDIS_URL
						}
					}
				]
			}
		},
		{
			resolve: '@medusajs/medusa/notification',
			options: {
				providers: [
					{
						resolve: 'medusa-plugin-ses',
						id: 'ses',
						options: {
							channels: ['email'],
							sesClientConfig: {
								region: process.env.SES_REGION,
								credentials: {
									accessKeyId: process.env.SES_ACCESS_KEY_ID,
									secretAccessKey: process.env.SES_SECRET_ACCESS_KEY
								}
							},
							from: process.env.SES_FROM
						}
					},
					{
						resolve: '@medusajs/medusa/notification-local',
						id: 'local',
						options: {
							name: 'Local Notification Provider',
							channels: ['feed']
						}
					}
				]
			}
		},
		{
			key: Modules.ORDER,
			options: { generateCustomDisplayId }
		},
		{
			resolve: '@medusajs/medusa/payment',
			dependencies: [Modules.CACHING],
			options: {
				providers: [
					{
						resolve: '@medusajs/medusa/payment-stripe',
						id: 'stripe',
						options: {
							apiKey: process.env.STRIPE_API_KEY,
							webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
							capture: true,
							automatic_payment_methods: true,
							payment_description: process.env.STRIPE_PAYMENT_DESCRIPTION
						}
					}
				]
			}
		},
		{
			resolve: '@medusajs/medusa/rbac',
			options: {}
		},
		{
			resolve: '@medusajs/medusa/tax',
			options: {
				providers: [
					{
						resolve: 'medusa-plugin-tax-lookup',
						id: 'tax-lookup',
						options: {
							dataDirectory: './tax-data' // Directory where tax data files are stored
						}
					}
				]
			}
		},
		{
			resolve: '@medusajs/medusa/workflow-engine-redis',
			options: {
				redis: {
					redisUrl: process.env.WE_REDIS_URL
				}
			}
		},
		{
			resolve: './modules/company'
		},
		{
			resolve: './modules/quote'
		},
		{
			resolve: './modules/approval'
		}
	],
	plugins: [
		{
			resolve: `@medusajs/loyalty-plugin`,
			options: {}
		}
	]
})
