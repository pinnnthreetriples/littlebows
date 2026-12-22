import{Hs as e,Ns as t,mo as n}from"./main-DzZP8dLz.js";var r={name:`texture-bit`,vertex:{header:`

        struct TextureUniforms {
            uTextureMatrix:mat3x3<f32>,
        }

        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;
        `,main:`
            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
            @group(2) @binding(0) var uTexture: texture_2d<f32>;
            @group(2) @binding(1) var uSampler: sampler;


        `,main:`
            outColor = textureSample(uTexture, uSampler, vUV);
        `}},i={name:`texture-bit`,vertex:{header:`
            uniform mat3 uTextureMatrix;
        `,main:`
            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
        uniform sampler2D uTexture;


        `,main:`
            outColor = texture(uTexture, vUV);
        `}};function a(t,n){for(let r in t.attributes){let i=t.attributes[r],a=n[r];a?(i.format!=null||(i.format=a.format),i.offset!=null||(i.offset=a.offset),i.instance!=null||(i.instance=a.instance)):i.format||e(`Attribute ${r} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`)}o(t)}function o(e){let{buffers:n,attributes:r}=e,i={},a={};for(let e in n){let t=n[e];i[t.uid]=0,a[t.uid]=0}for(let e in r){let n=r[e];i[n.buffer.uid]+=t(n.format).stride}for(let e in r){let n=r[e];n.stride!=null||(n.stride=i[n.buffer.uid]),n.start!=null||(n.start=a[n.buffer.uid]),a[n.buffer.uid]+=t(n.format).stride}}var s=[];s[n.NONE]=void 0,s[n.DISABLED]={stencilWriteMask:0,stencilReadMask:0},s[n.RENDERING_MASK_ADD]={stencilFront:{compare:`equal`,passOp:`increment-clamp`},stencilBack:{compare:`equal`,passOp:`increment-clamp`}},s[n.RENDERING_MASK_REMOVE]={stencilFront:{compare:`equal`,passOp:`decrement-clamp`},stencilBack:{compare:`equal`,passOp:`decrement-clamp`}},s[n.MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`equal`,passOp:`keep`},stencilBack:{compare:`equal`,passOp:`keep`}},s[n.INVERSE_MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`not-equal`,passOp:`keep`},stencilBack:{compare:`not-equal`,passOp:`keep`}};function c(e,t,n,r,i,a){let o=n*r,s=Math.max(0,e),c=0;for(t=Math.min(t,o*i);s<t;){let e=a[c++],i=t-s;e.x=s%n,e.y=Math.floor(s/n)%r,e.z=Math.floor(s/o),e.width=n,e.height=1,e.depthOrArrayLayers=1,e.x>0||i<n?e.width=Math.min(n-e.x,i):e.y>0||i<o?e.height=Math.min(r-e.y,Math.floor(i/n)):(e.height=r,e.depthOrArrayLayers=Math.floor(i/o)),s+=e.width*e.height*e.depthOrArrayLayers}return c}export{i as a,r as i,s as n,a as r,c as t};